// A scripted stand-in for the AI model, for tests without an API key.
// Enabled only with GENIE_TEST_MODEL=scripted, and never on the production
// deployment. It drives the real MCP tools through the normal order flow
// (search → pick → add → preview → yes → place, plus cart and tracking),
// so the chat page, tool guards and side panel can be tested end to end.
// It is not Genie's brain: it understands only a few phrasings.
import "server-only";
import type { LanguageModelV3, LanguageModelV3Prompt, LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { isYes } from "./turn";

export function scriptedModelEnabled() {
  return process.env.GENIE_TEST_MODEL === "scripted" && process.env.VERCEL_ENV !== "production";
}

type Result = { name: string; data: Record<string, unknown>; ok: boolean };
type Step = { text?: string; call?: { name: string; input: Record<string, unknown> } };

function parseOutput(output: unknown): Record<string, unknown> {
  const o = output as { type?: string; value?: unknown } | undefined;
  let text: string | undefined;
  if (o?.type === "content" && Array.isArray(o.value)) text = (o.value as { type: string; text?: string }[]).find((c) => c.type === "text")?.text;
  else if (o?.type === "text") text = String(o.value);
  else if (o?.type === "json") {
    const v = o.value as { content?: { type: string; text?: string }[] };
    text = v?.content?.find((c) => c.type === "text")?.text ?? JSON.stringify(v);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { message: text };
  }
}

/** Tool results in prompt order, split into before and after the last user message. */
function read(prompt: LanguageModelV3Prompt) {
  let lastUser = "";
  let lastUserIndex = -1;
  prompt.forEach((m, i) => {
    if (m.role === "user") {
      lastUserIndex = i;
      lastUser = m.content.map((c) => (c.type === "text" ? c.text : "")).join(" ").trim();
    }
  });
  const all: (Result & { index: number })[] = [];
  prompt.forEach((m, i) => {
    if (m.role !== "tool") return;
    for (const c of m.content) {
      if (c.type !== "tool-result") continue;
      const data = parseOutput(c.output);
      all.push({ name: c.toolName, data, ok: data.ok !== false, index: i });
    }
  });
  return { lastUser, before: all.filter((r) => r.index < lastUserIndex), turn: all.filter((r) => r.index > lastUserIndex) };
}

type Option = { id: string; name: string; restaurant: string; price: number; eta: number };

function options(search: Result | undefined): Option[] {
  // Accepts the full search result and the compact copy the model sees (compact.ts).
  type D = { id: string; name: string; price: number; eta_minutes?: number; eta_min?: number };
  const results = ((search?.data.results as { name: string; top_dishes?: D[]; dishes?: D[] }[]) ?? []).map((r) => ({
    name: r.name,
    top_dishes: (r.top_dishes ?? r.dishes ?? []).map((d) => ({ ...d, eta_minutes: d.eta_minutes ?? d.eta_min ?? 0 })),
  }));
  return results
    .filter((r) => r.top_dishes?.length)
    .slice(0, 3)
    .map((r) => ({ id: r.top_dishes![0].id, name: r.top_dishes![0].name, restaurant: r.name, price: r.top_dishes![0].price, eta: r.top_dishes![0].eta_minutes }));
}

const FOODS = ["biryani", "dosa", "idli", "pizza", "burger", "thali", "paneer", "noodles", "momos", "rolls", "chinese", "south indian", "north indian", "street food", "desserts"];
const last = (rs: Result[], name: string) => [...rs].reverse().find((r) => r.name === name);
const say = (text: string): Step => ({ text });
const call = (name: string, input: Record<string, unknown> = {}): Step => ({ call: { name, input } });

export function nextStep(prompt: LanguageModelV3Prompt): Step {
  const { lastUser, before, turn } = read(prompt);
  const text = lastUser.toLowerCase();
  const lastInTurn = turn.at(-1);
  const refusal = lastInTurn && !lastInTurn.ok ? String(lastInTurn.data.message ?? "That didn't work.") : null;
  if (refusal) return say(`I couldn't do that: ${refusal}`);

  // Follow the code checklist from the system prompt (see checklist.ts).
  const system = prompt.find((m) => m.role === "system");
  const checklist = system && typeof system.content === "string" ? system.content.split("Checklist for this turn (decided in code):")[1] ?? "" : "";
  const followed = followChecklist(checklist, turn);
  if (followed) return followed;

  // "yes" to the preview → place the order.
  if (isYes(lastUser)) {
    const placed = last(turn, "place_order");
    if (placed) {
      const d = placed.data;
      return say(`Done! Order **${d.order_id}** is placed: ₹${d.total}, arriving in about ${d.eta_minutes} minutes. You can cancel while it still says “placed”.`);
    }
    const preview = last([...before, ...turn], "preview_order");
    if (!preview) return say("There's no order preview to confirm yet. What would you like to eat?");
    const total = Number(preview.data.total);
    return call("place_order", { confirmation_id: preview.data.confirmation_id, ...(total > 2000 ? { confirm_total: total } : {}) });
  }

  if (/\bcart\b/.test(text)) {
    const cart = last(turn, "view_cart");
    if (!cart) return call("view_cart");
    const items = (cart.data.items as { name: string; quantity: number }[]) ?? [];
    return say(items.length ? `Your cart: ${items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}. Total **₹${cart.data.total}**.` : "Your cart is empty.");
  }

  if (/where|track|status/.test(text)) {
    const t = last(turn, "track_order");
    if (!t) return call("track_order");
    return say(`Order **${t.data.order_id}** is ${String(t.data.status).replaceAll("_", " ")}${t.data.minutes_remaining ? `, about ${t.data.minutes_remaining} min to go` : ""}.`);
  }

  // Picking one of the options from the last search.
  const opts = options(last(before, "search_restaurants"));
  const pickIndex = /\b(first|1|one)\b/.test(text) ? 0 : /\b(second|2|two)\b/.test(text) ? 1 : /\b(third|3|three)\b/.test(text) ? 2 : opts.findIndex((o) => text.includes(o.name.toLowerCase().split(" ")[0]));
  if (opts.length && pickIndex >= 0 && opts[pickIndex]) {
    const pick = opts[pickIndex];
    if (!last(turn, "add_to_cart")) return call("add_to_cart", { dish_id: pick.id, quantity: 1, replace_cart: true });
    if (!last(turn, "preview_order")) return call("preview_order");
    return say(`Here's your order preview for **${pick.name}**. Say yes and I'll place it, or tell me what to change.`);
  }

  // Otherwise: search.
  const search = last(turn, "search_restaurants");
  if (!search) {
    const input: Record<string, unknown> = {};
    const price = /(?:under|below|less than|within)\s*(?:rs\.?|₹)?\s*(\d{2,5})/.exec(text);
    const eta = /(\d{1,3})\s*(?:min|mins|minutes)/.exec(text);
    if (price) input.max_price = Number(price[1]);
    if (eta) input.max_eta_minutes = Number(eta[1]);
    if (/spicy|hot\b/.test(text)) input.min_spice = 3;
    const food = FOODS.find((f) => text.includes(f));
    if (food) input.query = food;
    return call("search_restaurants", input);
  }
  const found = options(search);
  if (!found.length) return say("I couldn't find anything that fits your profile and those limits. Try a higher price or a longer delivery time?");
  return say(
    `Here's what fits your profile:\n${found.map((o, i) => `${i + 1}. **${o.name}** from ${o.restaurant} · ₹${o.price} · about ${o.eta} min`).join("\n")}\nWant one of these? Say the number.`,
  );
}

const usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

export function scriptedModel(): LanguageModelV3 {
  return {
    specificationVersion: "v3",
    provider: "twiggy",
    modelId: "scripted-test-model",
    supportedUrls: {},
    async doGenerate() {
      throw new Error("scripted model supports streaming only");
    },
    async doStream({ prompt, toolChoice, tools }) {
      let step = nextStep(prompt);
      // Behave like a real model: no tool calls when tools are off or not offered.
      const offered = new Set((tools ?? []).map((t) => t.name));
      if (step.call && (toolChoice?.type === "none" || !offered.has(step.call.name))) {
        if (process.env.GENIE_TEST_LOG) console.log(`scripted: tool ${step.call.name} blocked (toolChoice ${toolChoice?.type}, offered ${[...offered].join(",")})`);
        step = { text: "(tools are off for this reply)" };
      }
      if (process.env.GENIE_TEST_LOG) console.log(`scripted: toolChoice=${toolChoice?.type ?? "auto"} tools=${offered.size}`);
      const parts: LanguageModelV3StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (step.call) {
        parts.push({ type: "tool-call", toolCallId: `call_${Math.random().toString(36).slice(2, 10)}`, toolName: step.call.name, input: JSON.stringify(step.call.input) });
        parts.push({ type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage });
      } else {
        parts.push({ type: "text-start", id: "t" });
        for (const word of (step.text ?? "").split(/(?<=\s)/)) parts.push({ type: "text-delta", id: "t", delta: word });
        parts.push({ type: "text-end", id: "t" });
        parts.push({ type: "finish", finishReason: { unified: "stop", raw: undefined }, usage });
      }
      const stream = new ReadableStream<LanguageModelV3StreamPart>({
        async start(controller) {
          for (const p of parts) {
            controller.enqueue(p);
            if (p.type === "text-delta") await new Promise((r) => setTimeout(r, 15));
          }
          controller.close();
        },
      });
      return { stream };
    },
  };
}

/** Act on the checklist's note the way a well-behaved model would. */
function followChecklist(note: string, turn: Result[]): Step | null {
  if (!note) return null;
  if (note.includes("ASK ONE QUESTION")) {
    const which = /which of (.+)\?/.exec(note);
    if (which) return say(`Which one do you mean: ${which[1].split(" / ").join(" or ")}?`);
    if (note.includes("cart is empty")) return say("Happy to! Which dish would you like two of, and from which restaurant?");
    return say("Sure! What are you in the mood for: South Indian, North Indian, or something spicy under your budget?");
  }
  // Plan G16: "Reorder their usual from X: add_to_cart D2114 × 2, D0007 × 1."
  const usual = /Reorder their usual from .+?: add_to_cart ([^.(]+)/.exec(note);
  if (usual) {
    const wanted = [...usual[1].matchAll(/(D\d{4}) × (\d+)/g)].map((m) => ({ dish_id: m[1], quantity: Number(m[2]) }));
    const added = turn.filter((r) => r.name === "add_to_cart").length;
    if (added < wanted.length) return call("add_to_cart", wanted[added]);
    if (!last(turn, "preview_order")) return call("preview_order");
    return say("Here's your usual again. Say yes and I'll place it, or tell me what to change.");
  }
  const set = /Set .+? \((D\d{4})\) to quantity (\d+)/.exec(note);
  const remove = /Remove .+? \((D\d{4})\): call update_cart_item/.exec(note);
  if (set || remove) {
    if (!last(turn, "update_cart_item")) return call("update_cart_item", { dish_id: (set ?? remove)![1], quantity: set ? Number(set[2]) : 0 });
    if (!last(turn, "preview_order")) return call("preview_order");
    return say("Updated. Here's the new preview; say yes to place it.");
  }
  const swap = /Swap (.+?) \((D\d{4})\) for "(.+?)"/.exec(note);
  const swapOpen = /wants to swap (.+?) \((D\d{4})\) but didn't say/.exec(note);
  if (swap || swapOpen) {
    const cart = last(turn, "view_cart");
    if (!cart) return call("view_cart");
    const menu = last(turn, "get_menu");
    const restaurant = (cart.data.restaurant as { id?: string } | null)?.id;
    if (!menu) return call("get_menu", { restaurant_id: restaurant });
    const oldId = (swap ?? swapOpen)![2];
    const dishes = ((menu.data.dishes ?? menu.data.safe_dishes) as { id: string; name: string; price: number; safe_for_you?: boolean }[] ?? []).filter((d) => d.safe_for_you !== false && d.id !== oldId);
    if (swapOpen) return say(`What would you like instead? From the same place: ${dishes.slice(0, 3).map((d) => `${d.name} (₹${d.price})`).join(", ")}.`);
    const want = swap![3].toLowerCase();
    const pick = dishes.find((d) => d.name.toLowerCase().includes(want));
    if (!pick) return say(`I couldn't find "${swap![3]}" there. Options: ${dishes.slice(0, 3).map((d) => d.name).join(", ")}.`);
    const qty = ((cart.data.items as { dish_id: string; quantity: number }[]) ?? []).find((i) => i.dish_id === oldId)?.quantity ?? 1;
    if (!last(turn, "update_cart_item")) return call("update_cart_item", { dish_id: oldId, quantity: 0 });
    if (!last(turn, "add_to_cart")) return call("add_to_cart", { dish_id: pick.id, quantity: qty });
    if (!last(turn, "preview_order")) return call("preview_order");
    return say(`Swapped for ${pick.name}. Here's the new preview; say yes to place it.`);
  }
  if (note.includes("there is no current order preview")) return say("There's no order preview to confirm yet. What would you like to eat?");
  return null;
}
