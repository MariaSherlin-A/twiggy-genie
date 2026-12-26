// POST /api/genie: Genie chat (AI SDK UI message stream).
// Genie uses the very same MCP server outside assistants use, connected
// in-process (no HTTP hop, no token needed for web users), so its tools and
// guardrails are identical to /mcp.
import { createMCPClient } from "@ai-sdk/mcp";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { convertToModelMessages, createUIMessageStreamResponse, stepCountIs, streamText, type ToolSet, type UIMessage } from "ai";
import { ensureReply } from "@/lib/genie/ensure-reply";
import { finishTurn } from "@/lib/genie/finish-turn";
import { askChoices } from "@/lib/genie/choices";
import { currentUser } from "@/lib/auth";
import type { User } from "@/lib/users";
import { compactForModel } from "@/lib/genie/compact";
import { genieConfigured, genieModel } from "@/lib/genie/model";
import { geniePrompt } from "@/lib/genie/prompt";
import { buildVocabulary, orderStep, planTurn, replyLanguage } from "@/lib/genie/checklist";
import {
  askedClarifyingLastTurn,
  cartChangedWithoutPreview,
  currentPreviewId,
  isYes,
  lastReplyHadOptions,
  lastUserText,
  onlyStatedFilters,
  placedSinceLastPreview,
  userNumbers,
  requestedQuantity,
  resolvePick,
  spendLimit,
  highValueStatus,
} from "@/lib/genie/turn";
import { catalogue } from "@/lib/commerce/catalogue";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { previewOrder, usualOrder } from "@/lib/commerce/orders";
import { refusalJSON, type CommerceErrorCode } from "@/lib/commerce/errors";
import { jsonError } from "@/lib/http";
import { buildMcpServer, run as runTool } from "@/lib/mcp/server";
import { clientIp, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_BODY_BYTES = 200_000;
const MAX_TOOL_CALLS = 8; // rule 6.4: per user message
const MAX_STEPS = MAX_TOOL_CALLS + 1; // room for the final answer
const TEMPERATURE = 0.2; // rule 6.4: low randomness
// Plan G18: keep the free AI quota alive for judges until 31 Jan.
const PER_USER_HOUR = 40;
const PER_IP_HOUR = 150;
const DAILY_CAP = Number(process.env.GENIE_DAILY_CAP) || 2000;

// Catalogue words used by the checklist to tell real requests from vague ones.
let vocabulary: Promise<Set<string>> | undefined;
function foodVocabulary() {
  vocabulary ??= catalogue().then((c) =>
    buildVocabulary(
      [...c.restaurants.values()].map((r) => r.cuisine),
      [...c.dishes.values()].map((d) => d.name),
    ),
  );
  vocabulary.catch(() => (vocabulary = undefined));
  return vocabulary;
}

const refusal = (code: CommerceErrorCode, message: string) => ({
  isError: true,
  content: [{ type: "text", text: JSON.stringify(refusalJSON(code, message)) }],
});

/**
 * Rule 6.1, order steps in code: place_order only runs when
 *  - the conversation's latest successful preview is still current (no cart
 *    change since), and its confirmation id is the one being placed,
 *  - the user's latest message is a plain yes ("yes / haan / confirm / ok"),
 *  - and no preview happened in this same turn.
 * Rule 6.4: at most MAX_TOOL_CALLS tool calls per user message.
 */
/**
 * The user's own spending limit from the chat ("a dinner under 350"): a cart
 * change that would take the total past it is refused, with the numbers, so
 * the model picks something cheaper or asks. Eval v1, intent 7.
 */
async function overLimit(user: User, limit: number, name: string, input: unknown): Promise<string | null> {
  if (name !== "add_to_cart" && name !== "update_cart_item") return null;
  const { dish_id, quantity, replace_cart } = (input ?? {}) as { dish_id?: string; quantity?: number; replace_cart?: boolean };
  const dish = (await catalogue()).dishes.get(String(dish_id ?? "").trim().toUpperCase());
  if (!dish) return null; // the tool itself reports an unknown dish
  const cart = await viewCart(user);
  const line = cart.items.find((i) => i.dish_id === dish.id);
  const qty = quantity ?? 1;
  // add_to_cart adds to an existing line; update_cart_item sets the line's quantity.
  const after =
    name === "add_to_cart"
      ? (replace_cart ? 0 : cart.total) + dish.price * qty
      : cart.total - (line ? line.price * line.quantity : 0) + dish.price * qty;
  if (qty <= 0 || after <= limit) return null;
  return `That would make the order ₹${after}, over the ₹${limit} limit the user set in this chat. Pick something cheaper or a smaller quantity, or ask the user whether to go over ₹${limit}.`;
}

function guardTools(
  tools: ToolSet,
  gate: {
    previewId: string | null;
    userSaidYes: boolean;
    user: User;
    limit: number | null;
    highValue: { total: number; yesCount: number } | null;
    said: Set<number>;
    /** Set once the turn is planned: the dish the user picked from a list, and how many they asked for. */
    pick?: { dish_id: string; quantity: number };
  },
): ToolSet {
  let previewedThisTurn = false;
  let calls = 0;
  return Object.fromEntries(
    Object.entries(tools).map(([name, t]) => [
      name,
      {
        ...t,
        // The model gets a compact copy of large results; the page gets the full one.
        toModelOutput: ({ output }: { output: unknown }) => compactForModel(name, output),
        execute: async (input: unknown, options: Parameters<NonNullable<typeof t.execute>>[1]) => {
          if (++calls > MAX_TOOL_CALLS) {
            return refusal("internal", `Tool limit of ${MAX_TOOL_CALLS} calls for this message reached. Answer the user with what you have.`);
          }
          if (name === "place_order") {
            const id = String((input as { confirmation_id?: unknown })?.confirmation_id ?? "").trim().toUpperCase();
            if (previewedThisTurn || !gate.previewId) {
              return refusal("await_user_confirmation", "Show the preview to the user and wait for their reply before placing the order.");
            }
            if (!gate.userSaidYes) {
              return refusal("await_user_confirmation", "The user's last message is not a clear yes. Ask them to confirm the preview first.");
            }
            if (gate.highValue && gate.highValue.yesCount < 2) {
              return refusal("reconfirm_total_required", `The total is ₹${gate.highValue.total}, above ₹2,000. Ask the user to confirm this amount once more and wait for their reply.`);
            }
            if (id !== gate.previewId) {
              return refusal("confirmation_invalid", `Use the confirmation id the user just agreed to: ${gate.previewId}.`);
            }
          }
          // Filters come from the user's words, never from the profile budget (eval v3, intent 5).
          if (name === "search_restaurants" && input && typeof input === "object") {
            const { input: clean, dropped } = onlyStatedFilters(input as Record<string, unknown>, gate.said, gate.limit);
            if (dropped.length) {
              console.warn("genie: dropped filters the user never stated:", dropped.join(", "));
              input = clean;
            }
          }
          // A pick from a list adds as many as the user asked for, not the model's guess (eval v4, intent 5).
          if (name === "add_to_cart" && gate.pick && input && typeof input === "object") {
            const q = (input as { quantity?: unknown }).quantity;
            if (q !== gate.pick.quantity) {
              console.warn(`genie: add_to_cart quantity ${String(q ?? 1)} set to the ${gate.pick.quantity} the user asked for`);
              input = { ...(input as object), quantity: gate.pick.quantity };
            }
          }
          if (gate.limit !== null) {
            const over = await overLimit(gate.user, gate.limit, name, input);
            if (over) return refusal("over_user_limit", over);
          }
          const out = await t.execute!(input, options);
          if (name === "preview_order" && !(out as { isError?: boolean })?.isError) previewedThisTurn = true;
          return out;
        },
      },
    ]),
  ) as ToolSet;
}

export async function POST(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "log in first");
  if (!genieConfigured()) return jsonError(503, "Genie is not configured: no AI model API key is set.");
  const busy = await limited([
    [`genie:user:${user.id}`, PER_USER_HOUR, 3600],
    [`genie:ip:${clientIp(req)}`, PER_IP_HOUR, 3600],
    ["genie:all", DAILY_CAP, 86400],
  ]);
  if (busy) return jsonError(429, "Genie is busy right now: too many messages. Please try again in a few minutes.");

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return jsonError(413, "conversation too long; start a new chat");
  let messages: UIMessage[];
  try {
    messages = (JSON.parse(raw) as { messages: UIMessage[] }).messages;
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
  } catch {
    return jsonError(400, "body must be { messages: UIMessage[] }");
  }
  messages = messages.slice(-MAX_MESSAGES);

  // In-process MCP: server and client linked by an in-memory transport.
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer(user);
  await server.connect(serverSide);
  const mcp = await createMCPClient({ transport: clientSide as never });
  const close = async () => {
    await mcp.close().catch(() => {});
    await server.close().catch(() => {});
  };

  try {
    const previewId = currentPreviewId(messages);
    const text = lastUserText(messages);
    const saidYes = isYes(text);
    const limit = spendLimit(messages);
    const highValue = previewId ? highValueStatus(messages) : null;
    const gate: Parameters<typeof guardTools>[1] = { previewId, userSaidYes: saidYes, user, limit, highValue, said: userNumbers(messages) };
    const tools = guardTools(await mcp.tools(), gate);
    const [cart, usual] = await Promise.all([viewCart(user), usualOrder(user)]); // rule 6.3: the live cart, every turn; G16: memory
    const askedLastTurn = askedClarifyingLastTurn(messages);

    // Rules 6.1 and 6.2: the order step and the ask-or-act decision, in code.
    const plan = planTurn({
      text,
      saidYes,
      cart: cart.items,
      previewId,
      askedLastTurn,
      lastReplyHadOptions: lastReplyHadOptions(messages),
      vocabulary: await foodVocabulary(),
      highValue,
      usual,
      resolvePick: (i) => resolvePick(messages, i, limit ?? user.budget),
      quantity: requestedQuantity(messages),
    });
    if (plan.mode === "act" && plan.kind !== "confirm" && plan.pick) gate.pick = plan.pick;
    const step = orderStep(cart.items, previewId, placedSinceLastPreview(messages));
    // Picker under Genie's question (cuisines open in the city, cart items, yes/no), built in code.
    const choices = askChoices(plan, (await catalogue()).restaurants.values(), user.city);
    const promptPlan =
      choices?.kind === "cuisine" && plan.mode === "ask"
        ? { ...plan, note: `${plan.note} A dropdown under your reply lists the cuisines open in ${user.city} (${choices.options.map((o) => o.label).join(", ")}): ask in one short, friendly sentence what they feel like; you may name two or three of these.` }
        : plan;
    const { model, served } = genieModel((e, next) => {
      console.warn(`genie: model failed, trying ${next}`, e instanceof Error ? e.message : e);
    });
    // For the trace and the eval report: which models answered, and how many calls.
    const usedModels = new Set<string>();
    let modelCalls = 0;
    const started = Date.now();

    const system = geniePrompt(user, { cart, askedClarifyingLastTurn: askedLastTurn, plan: promptPlan, step, language: replyLanguage(text), limit, usual });
    const result = streamText({
      model,
      system,
      temperature: TEMPERATURE,
      maxRetries: 1, // the model chain already moves on to the next model
      onStepFinish: () => {
        modelCalls++;
        usedModels.add(served());
      },
      // Passing the tools makes earlier turns' results compact too.
      messages: await convertToModelMessages(messages, { ignoreIncompleteToolCalls: true, tools }),
      // "ask" → no tools sent at all: the reply can only be the one question.
      // (toolChoice "none" is ignored by Ollama, and a tool call then ended the
      // turn with AI_ToolChoiceViolationError and an empty reply.)
      // "confirm" → only what placing and tracking need.
      ...(plan.mode === "ask"
        ? {}
        : plan.kind === "confirm"
          ? { tools, activeTools: ["place_order", "view_cart", "track_order"] }
          : { tools }),
      stopWhen: stepCountIs(plan.mode === "ask" ? 1 : MAX_STEPS),
      // A cart change should end with a fresh preview. Once the cart has changed
      // with no preview since, each later step carries a reminder. All tools stay
      // offered (a swap still needs add_to_cart after the removal), and the choice
      // isn't forced: Groq's gpt-oss errors when a forced tool call is skipped.
      ...(plan.mode === "act" && plan.kind !== "confirm"
        ? {
            prepareStep: ({ steps }: { steps: { toolResults?: { toolName: string; output?: unknown }[] }[] }) =>
              cartChangedWithoutPreview(steps)
                ? { system: `${system}\n\nReminder (from code): the cart changed in this turn and there is no fresh preview yet. Finish any remaining cart steps, then call preview_order before you reply.` }
                : undefined,
          }
        : {}),
      abortSignal: req.signal,
      onFinish: close,
      onAbort: close,
      onError: async ({ error }) => {
        console.error("genie stream error", error);
        await close();
      },
    });

    // ensureReply: a turn that ends with no text gets a short fallback reply, never an empty bubble.
    const ui = result.toUIMessageStream({
      messageMetadata: ({ part }) =>
        part.type === "start"
          ? choices
            ? { choices }
            : undefined
          : part.type === "finish"
          ? {
              model: [...usedModels].join(", ") || served(),
              modelCalls,
              inputTokens: part.totalUsage?.inputTokens ?? null,
              outputTokens: part.totalUsage?.outputTokens ?? null,
              ms: Date.now() - started,
            }
          : undefined,
      onError: (error) => {
        const m = error instanceof Error ? error.message : String(error);
        // The free plan's daily allowance (Groq: tokens or requests per day) refills over hours, not a minute.
        if (/per day|\(TPD\)|\(RPD\)/i.test(m))
          return "Genie is busy right now: the free AI plan behind Genie has used today's allowance. It refills through the day.";
        // The AI provider's own rate limit (for example Groq's free plan): say so plainly.
        if (/rate.?limit|too many requests|tokens per minute|requests per day|quota/i.test(m))
          return "Genie is busy right now: the AI service's usage limit was reached. Please try again in a minute.";
        return "Genie ran into a problem talking to the AI model. Please try again.";
      },
    });
    // finishTurn: a cart change ends with a real preview, and unmatched searches list their safe alternatives (in code).
    const pick = plan.mode === "act" && plan.kind !== "confirm" ? plan.pick : undefined;
    const finished =
      plan.mode === "act" && plan.kind !== "confirm"
        ? finishTurn(
            ui,
            () => runTool(() => previewOrder(user)),
            pick && {
              input: pick,
              // Same rules as the model's own add: the user's chat limit, then the tool's diet/allergen/city checks.
              add: async () => {
                if (limit !== null && (await overLimit(user, limit, "add_to_cart", pick))) return null;
                return runTool(() => addToCart(user, pick));
              },
            },
          )
        : ui;
    return createUIMessageStreamResponse({ stream: ensureReply(finished) });
  } catch (e) {
    await close();
    throw e;
  }
}
