// Genie's turn checklist (plan G13, rules 6.1 and 6.2), in code.
// Before each reply, this reads the user's message, the live cart and the
// order step, and decides:
//   - ask: the dish, quantity, item or replacement is unclear, so the reply
//     must be ONE question and the route turns tools off for it;
//   - act: what to do, with references like "make it two" or "swap the
//     paneer" already resolved to cart items.
// Never two questions in a row: after a clarifying question, the plan is
// always "act" (offer concrete options if still unclear).
// Pure functions, unit-tested in checklist.test.ts.

export type CartItem = { dish_id: string; name: string; quantity: number; price: number };
export type OrderStep = "browsing" | "cart" | "previewed" | "placed";

export type Plan =
  | { mode: "ask"; reason: "vague_request" | "nothing_to_change" | "which_item" | "reconfirm_total"; options: string[]; note: string }
  | { mode: "act"; kind: "confirm"; confirmationId: string; note: string }
  | { mode: "act"; kind: "nothing_to_confirm" | "edit" | "swap" | "request" | "other"; note: string; pick?: { dish_id: string; quantity: number } };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, ek: 1, single: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4,
  five: 5, paanch: 5, panch: 5, six: 6, chhe: 6, seven: 7, saat: 7, eight: 8, aath: 8, nine: 9, nau: 9, ten: 10, das: 10,
};
const NUM = "(\\d{1,3}|" + Object.keys(NUMBER_WORDS).join("|") + ")";
const toNumber = (w: string) => (/^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w]);

// Words that say nothing about which dish is meant.
const GENERIC = new Set([
  "regular", "special", "combo", "family", "pack", "half", "full", "plate", "large", "small", "medium", "classic",
  "with", "and", "the", "masala", "style", "house", "mini", "jumbo", "extra", "fresh", "hot",
]);
const PRONOUN = /\b(it|that|this|them|those|these|same|ye|yeh|isko|usko|wo|woh)\b/;
const REQUEST = /\b(something|anything|kuch|kuchh|food|eat|khana|hungry|bhook|order|suggest|recommend|surprise|craving|mood)\b/;
const CONSTRAINT =
  /(₹|\brs\.?\b|\bunder\b|\bbelow\b|\bcheap|\bbudget|\bspic|\bmild|\bveg\b|\bvegetarian|\bvegan|\bjain|\bnon[- ]?veg|\bchicken|\bmutton|\bfish|\begg|\bpaneer|\bmin(ute)?s?\b|\bfast|\bquick|\bhealthy|\bsweet|\bdessert|\bbreakfast|\blunch|\bdinner|\bsnack|\bdrink|\bnear)/;

export function normalise(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}₹\s'-]/gu, " ").replace(/\s+/g, " ").trim();
}

/** Words of a dish name that can identify it ("Paneer Butter Masala" → paneer, butter). */
export function nameWords(name: string): string[] {
  return normalise(name.replace(/\(.*?\)/g, " "))
    .split(" ")
    .filter((w) => w.length >= 3 && !GENERIC.has(w));
}

/** Cart items the text names; with one item in the cart, "it/that" means that item. */
export function matchItems(text: string, items: CartItem[]): CartItem[] {
  const t = ` ${normalise(text)} `;
  const named = items.filter((i) => nameWords(i.name).some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `)));
  if (named.length) return named;
  if (items.length === 1 && (PRONOUN.test(t) || !/\b(the|a|an)\s+\w+/.test(t))) return items;
  return [];
}

type Edit =
  | { type: "set"; quantity: number }
  | { type: "add"; quantity: number }
  | { type: "double" }
  | { type: "remove" }
  | { type: "swap"; target: string; replacement: string | null }
  | { type: "pick"; index: number };

const isNumberWord = (s: string) => /^\d+$/.test(s) || s in NUMBER_WORDS;

/** "make it two", "one more", "remove the naan", "swap the paneer for dal", "2" … */
export function parseEdit(text: string): Edit | null {
  const t = normalise(text);
  const swap =
    /\b(?:swap|replace|switch|exchange|badal|badlo|change)\b(?:\s+(?:the|my))?\s*([\p{L}\s]*?)\s+(?:for|with|to|into|se)\s+(?:a |an |the |some )?([\p{L}\s]+)$/u.exec(t) ??
    /\binstead of (?:the |my )?([\p{L}\s]+?),?\s+(?:get|give|order|add|i want|make it)?\s*(?:a |an |the |some )?([\p{L}\s]+)$/u.exec(t) ??
    /\b([\p{L}\s]+?) (?:ki|ke) jagah ([\p{L}\s]+)$/u.exec(t);
  if (swap && !isNumberWord(swap[2].trim())) return { type: "swap", target: swap[1].trim(), replacement: swap[2].trim() || null };
  if (/\b(swap|replace|switch|exchange|badal|badlo)\b/.test(t)) return { type: "swap", target: t, replacement: null };

  if (/\b(remove|delete|drop|hatao|hata do|hata dena|nikalo|don'?t want|no more)\b/.test(t)) return { type: "remove" };

  const more = new RegExp("\\b" + NUM + "\\s+(?:more|aur|extra)\\b|\\b(?:another|one more|ek aur)\\b").exec(t);
  if (more) return { type: "add", quantity: more[1] ? toNumber(more[1]) : 1 };
  if (/\bdouble (it|that|them|the order)\b/.test(t)) return { type: "double" };

  const bare = new RegExp("^(?:the |option |number |no )?(?:" + NUM + "|first|second|third)(?: one| option| wala| vala)?$").exec(t);
  if (bare) return { type: "pick", index: bare[1] ? toNumber(bare[1]) : t.includes("first") ? 1 : t.includes("second") ? 2 : 3 };
  // "go with your first suggestion", "I'll take the second option", "pehla wala"
  const phrased = /^(?:ok |okay |yes |sure )?(?:go with|take|pick|choose|get|order|i'?ll (?:take|have|go with)|let'?s (?:go with|get)|give me)?\s*(?:the |your )?(first|second|third|1st|2nd|3rd|pehla|pehli|doosra|doosri|teesra) ?(?:one|option|suggestion|choice|dish|wala|wali|vala)?(?: please| one please)?$/.exec(t);
  if (phrased && phrased[1]) return { type: "pick", index: /^(first|1st|pehl)/.test(phrased[1]) ? 1 : /^(second|2nd|doos)/.test(phrased[1]) ? 2 : 3 };

  const set =
    new RegExp("\\b(?:make|change|set|update|keep)\\b(?:\\s+\\p{L}+){0,4}?\\s+(?:to\\s+|as\\s+)?" + NUM + "\\b", "u").exec(t) ??
    new RegExp("\\b(?:only|just|sirf)\\s+" + NUM + "\\b").exec(t) ??
    new RegExp("^" + NUM + "\\s+(?:of (?:it|them|those|these)|plates?|portions?)$").exec(t);
  if (set) return { type: "set", quantity: toNumber(set[1]) };
  return null;
}

/** Order step from the cart and the conversation's current preview. */
export function orderStep(cartItems: CartItem[], previewId: string | null, placedSincePreview: boolean): OrderStep {
  if (previewId) return "previewed";
  if (cartItems.length) return "cart";
  return placedSincePreview ? "placed" : "browsing";
}

/**
 * The plan for this turn. `vocabulary` holds lower-case cuisine names and
 * dish-name words from the catalogue, used to tell a real request
 * ("paneer under 200") from a vague one ("something nice").
 */
export function planTurn(input: {
  text: string;
  saidYes: boolean;
  cart: CartItem[];
  previewId: string | null;
  askedLastTurn: boolean;
  /** Genie's last reply listed numbered options, so "2" means option 2. */
  lastReplyHadOptions?: boolean;
  /** Resolves "the first one" to the dish it means, from the last reply's list and tools (in code). */
  resolvePick?: (index: number) => { dish_id: string; name: string; restaurant: string; price: number } | null;
  /** How many the user asked for ("for two", "10 biryanis"), if they said. */
  quantity?: number | null;
  vocabulary: Set<string>;
  /** The current preview is above ₹2,000: its total and the user's yeses since it. */
  highValue?: { total: number; yesCount: number } | null;
  /** The user's usual order from their history (plan G16), re-checked now. */
  usual?: Usual | null;
}): Plan {
  const { text, saidYes, cart, previewId, askedLastTurn, vocabulary } = input;
  const t = normalise(text);
  const act = (kind: "nothing_to_confirm" | "edit" | "swap" | "request" | "other", note: string): Plan => ({ mode: "act", kind, note });
  const ask = (reason: "vague_request" | "nothing_to_change" | "which_item", options: string[], note: string): Plan =>
    askedLastTurn
      ? act("other", `${note} BUT you already asked a question last turn: do not ask again. Make the most reasonable choice and say which, or show 2-3 concrete options.`)
      : { mode: "ask", reason, options, note };

  // 1. A yes.
  if (saidYes) {
    // Rule 5.3: above ₹2,000 the first yes gets one more question with the amount;
    // only a second yes places the order (with confirm_total). Never skipped.
    if (previewId && input.highValue && input.highValue.yesCount < 2) {
      const amount = "₹" + input.highValue.total.toLocaleString("en-IN");
      return {
        mode: "ask",
        reason: "reconfirm_total",
        options: [],
        note: `The total is ${amount}, above ₹2,000. Don't place the order yet. Ask ONE short question: confirm the amount ${amount} once more (for example "That's ${amount} in total. Shall I place it?").`,
      };
    }
    if (previewId)
      return {
        mode: "act",
        kind: "confirm",
        confirmationId: previewId,
        note: `The user said yes to preview ${previewId}. Call place_order with confirmation_id "${previewId}" (and confirm_total if the preview asked for it), then tell them the order id and ETA.`,
      };
    return act("nothing_to_confirm", "The user said yes, but there is no current order preview. Don't place anything. If the cart has items, call preview_order and show it; otherwise say there is nothing to confirm and ask what they'd like.");
  }

  // 2. "My usual" / "same as last time" (plan G16): memory from past orders.
  if (USUAL_RE.test(t)) {
    const u = input.usual;
    if (!u) return act("other", "The user asked for their usual, but they have no past orders yet. Say so in one line and ask what they'd like.");
    if (!u.can_reorder)
      return act("other", `Their usual from ${u.restaurant.name} can't be reordered now (${u.why_not ?? "nothing on it is available"}). Say so and offer to find something similar.`);
    const items = u.items.filter((i) => !i.not_available);
    const missing = u.items.filter((i) => i.not_available);
    return act(
      "request",
      `Reorder their usual from ${u.restaurant.name}: add_to_cart ${items.map((i) => `${i.dish_id} × ${i.quantity}`).join(", ")}` +
        `${cart.length ? " (the cart already has items: if they're from another restaurant, ask before replacing)" : ""}.` +
        `${missing.length ? ` Tell them ${missing.map((i) => `${i.name} (${i.not_available})`).join(", ")} can't be added now.` : ""}` +
        " Then call preview_order and show it.",
    );
  }

  // 3. A change to the cart (or a pick from the last list).
  let edit = parseEdit(text);
  if (edit?.type === "pick") {
    if (input.lastReplyHadOptions || !cart.length) {
      const d = input.resolvePick?.(edit.index);
      const q = input.quantity ?? 1;
      if (d)
        return {
          mode: "act" as const,
          kind: "request" as const,
          note: (
            `The user picked option ${edit.index}: ${d.name} (${d.dish_id}) from ${d.restaurant}, ₹${d.price} each (resolved in code from your last list). Call add_to_cart with dish_id "${d.dish_id}" and quantity ${q}${cart.length ? " (if the cart has another restaurant, ask before replacing it)" : ""}, then call preview_order and show it. Don't ask which dish or how many.`
          ),
          pick: { dish_id: d.dish_id, quantity: q },
        };
      return act("other", `The user picked option ${edit.index} from your last list. Act on that option (add it to the cart, then preview).`);
    }
    edit = { type: "set", quantity: edit.index };
  }
  if (edit) {
    if (!cart.length)
      return ask("nothing_to_change", [], "The user wants to change their order, but the cart is empty and nothing says what they mean. Ask ONE short question: which dish (and from where) they'd like.");
    let targets = matchItems(edit.type === "swap" ? edit.target : text, cart);
    if (edit.type === "swap" && targets.length === 0 && cart.length === 1) targets = cart;
    if (targets.length !== 1) {
      const names = cart.map((i) => i.name);
      return ask("which_item", names, `The change could mean more than one cart item. Ask ONE short question: which of ${names.join(" / ")}?`);
    }
    const it = targets[0];
    const after = "The cart changed, so any earlier preview is void: call preview_order again and show it before ordering.";
    if (edit.type === "remove") return act("edit", `Remove ${it.name} (${it.dish_id}): call update_cart_item with quantity 0. ${after}`);
    if (edit.type === "swap") {
      return edit.replacement
        ? act("swap", `Swap ${it.name} (${it.dish_id}) for "${edit.replacement}". Do ALL of these steps in this turn, in order: (1) get_menu for the same restaurant and find the dish id for "${edit.replacement}" (if it isn't there or isn't safe, say so, change nothing and offer 2-3 safe dishes from that menu); (2) update_cart_item ${it.dish_id} quantity 0; (3) add_to_cart the replacement with quantity ${it.quantity}; (4) preview_order and show it. Don't stop after step 2.`)
        : act("swap", `The user wants to swap ${it.name} (${it.dish_id}) but didn't say for what. Call get_menu for the same restaurant and offer 2-3 safe alternatives in ONE question. Don't change the cart yet.`);
    }
    const qty = edit.type === "add" ? it.quantity + edit.quantity : edit.type === "double" ? it.quantity * 2 : edit.quantity;
    if (qty > 10) return act("edit", `The user asked for ${qty} × ${it.name}; the limit is 10 per dish. Explain that and offer 10.`);
    return act("edit", `Set ${it.name} (${it.dish_id}) to quantity ${qty}: call update_cart_item. ${after}`);
  }

  // 4. A new request: is it specific enough to act on?
  const words = t.split(" ");
  const hasFood =
    CONSTRAINT.test(t) || words.some((w) => w.length >= 3 && vocabulary.has(w)) || [...vocabulary].some((v) => v.includes(" ") && t.includes(v));
  if (REQUEST.test(t) && !hasFood && words.length <= 12)
    return ask("vague_request", [], "The request doesn't say what kind of food. Ask ONE short question with exactly one question mark, and put 2-3 kinds of food inside that same sentence as examples (for example: \"What are you in the mood for: South Indian, North Indian or Chinese?\"). No second question, no question mark anywhere else. Tools are off, so name NO dishes, restaurants, prices or times: you have not searched yet.");
  if (hasFood)
    return act(
      "request",
      "Search with tool filters from the message (budget as max_price, time as max_eta_minutes, spicy as min_spice 3) and show 2-3 safe options as a numbered list (dish, restaurant, ₹, minutes), or add the dish if they named one exactly." +
        (input.quantity && input.quantity > 1 ? ` They want ${input.quantity}: use quantity ${input.quantity} when you add it.` : "") +
        " If the search says nothing matched, say so in one line and list its alternatives the same way.",
    );
  return act("other", "Answer directly; use tools for any fact.");
}

/** Lower-case cuisine names and dish-name words from the catalogue. */
export function buildVocabulary(cuisines: Iterable<string>, dishNames: Iterable<string>): Set<string> {
  const v = new Set<string>();
  for (const c of cuisines) {
    const n = normalise(c);
    v.add(n);
    for (const w of n.split(" ")) if (w.length >= 4) v.add(w);
  }
  for (const d of dishNames) for (const w of nameWords(d)) if (w.length >= 4) v.add(w);
  for (const w of ["biryani", "pizza", "burger", "dosa", "idli", "thali", "noodles", "momos", "chaat", "roll", "rolls", "curry", "rice", "naan", "roti", "paratha", "sandwich", "salad", "pasta", "chinese", "italian"]) v.add(w);
  return v;
}

export type Usual = {
  restaurant: { name: string };
  items: { dish_id: string; name: string; quantity: number; not_available?: string }[];
  can_reorder: boolean;
  why_not?: string;
};

const USUAL_RE = new RegExp(
  "\\b(my usual|the usual|usual order|same as (last time|before|usual)|same again|repeat (my |the )?(last |previous )?order|order (it )?again|last order again|wahi (wala|order)|phir se( wahi| same)?)\\b",
);

/** The checklist block for the system prompt. */
export function planForPrompt(plan: Plan, step: OrderStep): string {
  return `Order step (tracked in code): ${step}.
Checklist for this turn (decided in code): ${plan.mode === "ask" ? "ASK ONE QUESTION. Tools are off for this reply." : "ACT."}
${plan.note}`;
}

const HINGLISH = /\b(kya|hai|hain|karo|kar|mujhe|mujhko|chahiye|aur|nahi|nahin|haan|ji|wala|wali|jagah|hatao|dena|dedo|bhai|kuch|accha|acha|thoda|zyada|khana|khaana|batao|bhejo|mangao|ek|teen|chaar)\b/;

/** The language to reply in, from the user's latest message (decided in code, not by the model). */
export function replyLanguage(text: string): "English" | "Hinglish" | "Hindi" {
  if (/[\u0900-\u097F]/.test(text)) return "Hindi";
  const words = normalise(text).split(" ").filter((w) => HINGLISH.test(w));
  return words.length > 0 ? "Hinglish" : "English";
}
