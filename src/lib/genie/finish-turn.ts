// What a turn must end with, enforced in code on the streamed reply (eval
// v2-local, intents 15, 22, 34, 36). The model is asked to do both of these,
// but a small model sometimes doesn't:
//  - the cart changed in this turn but no preview_order followed (it wrote a
//    "preview" in plain text instead): the server runs preview_order itself and
//    adds the real preview card, so the user can say yes to it;
//  - a search found nothing that matches but returned safe alternatives, and
//    the reply names none of them: the server lists them, numbered, so "the
//    first one" can pick one.
// Everything else passes through unchanged. The added parts go just before
// the finish chunk, which carries the reply's metadata.

type Chunk = { type: string; [k: string]: unknown };
type Alt = { id: string; name: string; restaurant: string; price: number; eta_minutes?: number; over_limit_by?: number; same_kind?: boolean };

const CART_CHANGERS = new Set(["add_to_cart", "update_cart_item"]);

function parse(output: unknown): { ok: boolean; data: Record<string, unknown> } {
  const o = output as { content?: { type: string; text?: string }[]; isError?: boolean } | undefined;
  const text = o?.content?.find((c) => c.type === "text")?.text;
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  return { ok: !o?.isError && data.ok !== false, data };
}

const textChunks = (id: string, text: string): Chunk[] => [
  { type: "text-start", id },
  { type: "text-delta", id, delta: text },
  { type: "text-end", id },
];

export const AUTO_PREVIEW_TEXT = "Here's your order preview with the full total. Say **yes** to place it, or tell me what to change.";

export function alternativesText(alts: Alt[]): string {
  const lines = alts.slice(0, 3).map((a, i) => `${i + 1}. **${a.name}** from ${a.restaurant} · ₹${a.price}${typeof a.eta_minutes === "number" ? ` · about ${a.eta_minutes} min` : ""}`);
  return `These fit your profile and I can order them instead:\n${lines.join("\n")}\nWant one of these? Say the number.`;
}

/**
 * `pick`: a choice the checklist resolved in code ("the first one" → a dish id
 * and quantity). If the turn ends with the cart unchanged, the server adds it
 * itself (the add goes through the same rules) and then previews.
 */
/** Nothing fits under the user's price limit: the cheapest safe dishes above it, clearly marked. */
export function overLimitText(opts: Alt[], limit: number | null): string {
  const lines = opts.slice(0, 3).map((a, i) => `${i + 1}. **${a.name}** from ${a.restaurant} · ₹${a.price}${typeof a.over_limit_by === "number" ? ` (₹${a.over_limit_by} over)` : ""}`);
  const lead = opts[0]?.same_kind === false ? "Nothing of that kind is safe for you here at any price. The cheapest safe dishes of any kind" : "The cheapest safe options of that kind";
  return `${lead} cost more than ${limit ? `₹${limit}` : "your limit"}:\n${lines.join("\n")}\nI won't add one unless you tell me to go over the limit.`;
}

export function finishTurn<C extends Chunk>(
  stream: ReadableStream<C>,
  preview: () => Promise<unknown>,
  pick?: { input: { dish_id: string; quantity: number }; add: () => Promise<unknown> },
): ReadableStream<C> {
  const names = new Map<string, string>();
  let cartPending = false;
  let changedCart = false;
  let alternatives: Alt[] = [];
  let overLimit: Alt[] = [];
  let limitAsked: number | null = null;
  let said = "";
  return stream.pipeThrough(
    new TransformStream<C, C>({
      async transform(chunk, ctl) {
        if (chunk.type === "tool-input-available") names.set(String(chunk.toolCallId), String(chunk.toolName));
        if (chunk.type === "text-delta") said += String(chunk.delta ?? "");
        if (chunk.type === "tool-output-available") {
          const name = names.get(String(chunk.toolCallId));
          const r = parse(chunk.output);
          if (name && r.ok) {
            if (CART_CHANGERS.has(name)) cartPending = changedCart = true;
            if (name === "preview_order" || name === "clear_cart") cartPending = false;
            if (name === "search_restaurants" && r.data.nothing_matched === true) {
              alternatives = (r.data.alternatives as Alt[] | undefined) ?? [];
              overLimit = (r.data.over_limit_options as Alt[] | undefined) ?? [];
              limitAsked = typeof (r.data as { max_price?: unknown }).max_price === "number" ? Number((r.data as { max_price: number }).max_price) : limitFromHint(r.data.hint);
            }
          }
        }
        if (chunk.type === "finish") {
          const extra: Chunk[] = [];
          if (pick && !changedCart) {
            const id = "genie-auto-add";
            const output = await pick.add().catch(() => null);
            if (output && parse(output).ok) {
              extra.push(
                { type: "start-step" },
                { type: "tool-input-available", toolCallId: id, toolName: "add_to_cart", input: pick.input, dynamic: true },
                { type: "tool-output-available", toolCallId: id, output, dynamic: true },
                { type: "finish-step" },
              );
              cartPending = changedCart = true;
            }
          }
          if (cartPending) {
            const id = "genie-auto-preview";
            const output = await preview().catch(() => null);
            if (output && parse(output).ok) {
              extra.push(
                { type: "start-step" },
                { type: "tool-input-available", toolCallId: id, toolName: "preview_order", input: {}, dynamic: true },
                { type: "tool-output-available", toolCallId: id, output, dynamic: true },
                { type: "finish-step" },
                ...textChunks("genie-auto-preview-text", AUTO_PREVIEW_TEXT),
              );
            }
          } else if (!changedCart && alternatives.length) {
            const s = said.toLowerCase();
            if (!alternatives.some((a) => s.includes(a.name.toLowerCase()))) extra.push(...textChunks("genie-alternatives", alternativesText(alternatives)));
          } else if (!changedCart && overLimit.length) {
            const s = said.toLowerCase();
            if (!overLimit.some((a) => s.includes(a.name.toLowerCase()))) extra.push(...textChunks("genie-over-limit", overLimitText(overLimit, limitAsked)));
          }
          for (const c of extra) ctl.enqueue(c as C);
        }
        ctl.enqueue(chunk);
      },
    }),
  );
}

const limitFromHint = (hint: unknown): number | null => {
  const m = /costs ₹(\d+) or less/.exec(String(hint ?? ""));
  return m ? Number(m[1]) : null;
};
