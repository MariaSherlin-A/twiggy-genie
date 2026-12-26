// Order steps and ask-or-act state, read from the conversation in code
// (rules 6.1 and 6.2). Pure functions over UI messages, so they are unit-tested.
import type { UIMessage } from "ai";

const YES =
  /^(yes|yeah|yep|yup|y|haan|haa|han|ha|haanji|ji|ji haan|confirm|confirmed|ok|okay|okk|sure|go ahead|place it|place the order|place order|order it|do it|theek hai|thik hai|done|correct|perfect)\b/;
const NOT_YES = /\b(no|nahi|nahin|not|don'?t|wait|change|instead|cancel|remove|but|except|swap|add)\b/;

/** Rule 6.1: is this message a plain yes ("yes / haan / confirm / ok")? */
export function isYes(text: string): boolean {
  const t = text.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
  return YES.test(t) && !NOT_YES.test(t);
}

export function lastUserText(messages: UIMessage[]): string {
  const last = [...messages].reverse().find((m) => m.role === "user");
  return last?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim() ?? "";
}

type ToolPart = { type: string; toolName?: string; state?: string; output?: unknown };

function toolResult(part: ToolPart): { name: string; ok: boolean; data: Record<string, unknown> } | null {
  if (part.type !== "dynamic-tool" || part.state !== "output-available" || !part.toolName) return null;
  const out = part.output as { content?: { type: string; text?: string }[]; isError?: boolean } | undefined;
  const text = out?.content?.find((c) => c.type === "text")?.text;
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  return { name: part.toolName, ok: !out?.isError && data.ok !== false, data };
}

const CART_CHANGES = new Set(["add_to_cart", "update_cart_item", "clear_cart", "place_order"]);

/**
 * Rule 6.1: the confirmation id the user can be saying yes to: the latest
 * successful preview_order in the conversation, as long as nothing changed
 * the cart (or placed the order) after it. Null means "not previewed".
 */
export function currentPreviewId(messages: UIMessage[]): string | null {
  let id: string | null = null;
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    for (const p of m.parts as ToolPart[]) {
      const r = toolResult(p);
      if (!r || !r.ok) continue;
      if (r.name === "preview_order" && typeof r.data.confirmation_id === "string") id = r.data.confirmation_id;
      else if (CART_CHANGES.has(r.name)) id = null;
    }
  }
  return id;
}

/** Rule 6.2: did Genie's last reply ask a question without doing anything? */
export function askedClarifyingLastTurn(messages: UIMessage[]): boolean {
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  if (!lastAssistant) return false;
  const usedTools = lastAssistant.parts.some((p) => p.type === "dynamic-tool" || p.type.startsWith("tool-"));
  const text = lastAssistant.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();
  return !usedTools && text.endsWith("?");
}

/** Did Genie's last reply list numbered options ("1. … 2. …")? Then "2" picks one. */
export function lastReplyHadOptions(messages: UIMessage[]): boolean {
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const text = lastAssistant?.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n") ?? "";
  return /(^|\n)\s*1[.)]\s.+\n\s*2[.)]\s/.test(text);
}

/** Has an order been placed since the conversation's last preview? */
export function placedSinceLastPreview(messages: UIMessage[]): boolean {
  let placed = false;
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    for (const p of m.parts as ToolPart[]) {
      const r = toolResult(p);
      if (!r || !r.ok) continue;
      if (r.name === "place_order") placed = true;
      else if (r.name === "preview_order" || CART_CHANGES.has(r.name)) placed = false;
    }
  }
  return placed;
}

type StepLike = { toolResults?: { toolName: string; output?: unknown }[] };
const CART_CHANGERS = new Set(["add_to_cart", "update_cart_item"]);

/**
 * True when this turn changed the cart successfully and has not previewed
 * since. The route then reminds the model, on each later step, to call
 * preview_order before replying (models sometimes stop early after a change).
 */
export function cartChangedWithoutPreview(steps: StepLike[]): boolean {
  let pending = false;
  for (const s of steps)
    for (const r of s.toolResults ?? []) {
      const failed = (r.output as { isError?: boolean } | undefined)?.isError === true;
      if (CART_CHANGERS.has(r.toolName) && !failed) pending = true;
      if (r.toolName === "preview_order" || r.toolName === "clear_cart") pending = false;
    }
  return pending;
}

// ---- the user's own spending limit for this chat (eval v1, intent 7) --------
// "a dinner under 350" is a limit on the order total, not on each dish.
// The latest limit the user stated in the chat applies until they state a new
// one or lift it ("no limit", "go over"). The route refuses cart changes that
// would pass it; the profile budget stays a warning (rule 5.3).
const LIMIT_RE =
  /(?:under|below|within|less than|upto|up to|max(?:imum)?|budget(?: of| is)?|not more than|no more than)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b|(?:₹|rs\.?\s*)(\d{2,5})\s*(?:ke andar|tak|max)|\b(\d{2,5})\s*(?:ke andar|ke neeche|tak)\b/i;
const LIFT_RE = /\b(no (budget|limit)|go over|over (the )?(budget|limit) is (ok|fine)|ignore (the )?(budget|limit)|budget doesn'?t matter)\b/i;

export function spendLimitIn(text: string): number | null | "lifted" {
  if (LIFT_RE.test(text)) return "lifted";
  const m = LIMIT_RE.exec(text);
  if (!m) return null;
  // "under 30 minutes" is a time, not money.
  const after = text.slice((m.index ?? 0) + m[0].length).trimStart();
  if (/^(min|mins|minutes|minute)\b/i.test(after)) return null;
  const n = Number(m[1] ?? m[2] ?? m[3]);
  return n >= 20 ? n : null;
}

export function spendLimit(messages: UIMessage[]): number | null {
  for (const m of [...messages].reverse()) {
    if (m.role !== "user") continue;
    const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ");
    const found = spendLimitIn(text);
    if (found === "lifted") return null;
    if (found !== null) return found;
  }
  return null;
}

/**
 * Rule 5.3: if the current preview is above ₹2,000 (requires_total_reconfirmation),
 * its total and how many plain yeses the user has sent since it, this message
 * included. Null when there is no current high-value preview.
 */
export function highValueStatus(messages: UIMessage[]): { total: number; yesCount: number } | null {
  let preview: { total: number; at: number } | null = null;
  messages.forEach((m, i) => {
    if (m.role !== "assistant") return;
    for (const p of m.parts as ToolPart[]) {
      const r = toolResult(p);
      if (!r || !r.ok) continue;
      if (r.name === "preview_order")
        preview = r.data.requires_total_reconfirmation ? { total: Number(r.data.total), at: i } : null;
      else if (CART_CHANGES.has(r.name)) preview = null;
    }
  });
  if (!preview) return null;
  const { total, at } = preview as { total: number; at: number };
  const yesCount = messages
    .slice(at + 1)
    .filter((m) => m.role === "user" && isYes(m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" "))).length;
  return { total, yesCount };
}

// ---- picks and quantities, resolved in code (eval v2-local, intents 5, 22, 30, 34) ----

export type PickedDish = { dish_id: string; name: string; restaurant: string; price: number };
type DishLike = { id: string; name: string; price: number; safe_for_you?: boolean };

/** The dishes the last reply that used search or menu tools could have offered, in tool order. */
function offered(messages: UIMessage[]): { dishes: PickedDish[]; byRestaurant: Map<string, PickedDish[]>; alternatives: PickedDish[]; text: string } | null {
  const assistants = messages.filter((m) => m.role === "assistant");
  const last = assistants.at(-1);
  if (!last) return null;
  const text = last.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n");
  // The options come from the latest reply that searched or read a menu (often the last one).
  for (const m of [...assistants].reverse()) {
    const dishes: PickedDish[] = [];
    const byRestaurant = new Map<string, PickedDish[]>();
    const alternatives: PickedDish[] = [];
    const add = (list: PickedDish[], d: DishLike, restaurant: string) => {
      if (d.safe_for_you === false) return;
      const p = { dish_id: d.id, name: d.name, restaurant, price: d.price };
      list.push(p);
      dishes.push(p);
    };
    for (const part of m.parts as ToolPart[]) {
      const r = toolResult(part);
      if (!r?.ok) continue;
      if (r.name === "search_restaurants") {
        for (const res of (r.data.results as { name: string; is_open?: boolean; top_dishes?: DishLike[] }[] | undefined) ?? []) {
          if (res.is_open === false) continue;
          const list: PickedDish[] = byRestaurant.get(res.name) ?? [];
          for (const d of res.top_dishes ?? []) add(list, d, res.name);
          byRestaurant.set(res.name, list);
        }
        for (const d of (r.data.alternatives as (DishLike & { restaurant: string })[] | undefined) ?? []) add(alternatives, d, d.restaurant);
      } else if (r.name === "get_menu" && r.data.can_order !== false) {
        const name = String((r.data.restaurant as { name?: string } | undefined)?.name ?? "");
        const list: PickedDish[] = byRestaurant.get(name) ?? [];
        for (const d of (r.data.dishes as DishLike[] | undefined) ?? []) add(list, d, name);
        byRestaurant.set(name, list);
      }
    }
    if (dishes.length) return { dishes, byRestaurant, alternatives, text };
  }
  return null;
}

const lower = (s: string) => s.toLowerCase().replace(/\*+/g, "");

/**
 * "the first one" / "go with your first suggestion": the dish that option means,
 * read from Genie's last numbered list and the tool results behind it. A line
 * that names a dish gives that dish; a line that names only a restaurant gives
 * its best-rated safe dish (within maxPrice if one fits). Null when unclear.
 */
export function resolvePick(messages: UIMessage[], index: number, maxPrice?: number | null): PickedDish | null {
  const o = offered(messages);
  if (!o) return null;
  const fits = (d: PickedDish) => !maxPrice || d.price <= maxPrice;
  const best = (list: PickedDish[]) => list.find(fits) ?? list[0] ?? null;
  const line = o.text
    .split("\n")
    .map((l) => /^\s*(\d+)[.)]\s+(.*)$/.exec(l))
    .find((m) => m && Number(m[1]) === index)?.[2];
  if (line) {
    const l = lower(line);
    const named = o.dishes.filter((d) => l.includes(lower(d.name))).sort((a, b) => b.name.length - a.name.length);
    if (named.length) {
      // The same dish name can appear at two restaurants: prefer the one named on the line.
      return named.find((d) => l.includes(lower(d.restaurant))) ?? named[0];
    }
    // Models often drop the size: "Chilli Paneer" for "Chilli Paneer (Regular)" (eval v4, intent 5).
    // Prefer the variant whose price is on the line, then the restaurant named on it.
    const base = (n: string) => lower(n.replace(/\s*\([^)]*\)\s*$/, ""));
    const loose = o.dishes.filter((d) => base(d.name).length > 2 && l.includes(base(d.name))).sort((a, b) => base(b.name).length - base(a.name).length);
    if (loose.length) {
      const top = loose.filter((d) => base(d.name) === base(loose[0].name));
      return top.find((d) => line.includes(`₹${d.price}`)) ?? top.find((d) => l.includes(lower(d.restaurant))) ?? best(top);
    }
    for (const [name, list] of o.byRestaurant) if (name && l.includes(lower(name))) return best(list);
    return null;
  }
  // No numbered list: the order the pick cards show (alternatives, else one dish per restaurant).
  if (o.alternatives.length) return o.alternatives[index - 1] ?? null;
  const perRestaurant = [...o.byRestaurant.values()].map(best).filter((d): d is PickedDish => !!d);
  return perRestaurant[index - 1] ?? null;
}

const QTY_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, teen: 3, chaar: 4, paanch: 5 }; // not "do"/"ek": English words too
const QTY = "(\\d{1,2}|" + Object.keys(QTY_WORDS).join("|") + ")";
const NOT_FOOD = /^(min|mins|minute|minutes|rupees?|rs|km|people|persons?|hours?|hrs?|pm|am)$/;

/**
 * How many the user asked for in their food request, if they said: "for two"
 * (people), "10 paneer biryanis", "do plate". Read from the latest user
 * message that has one, among the last three. Capped at 10 (the per-dish limit).
 */
export function requestedQuantity(messages: UIMessage[]): number | null {
  const users = messages.filter((m) => m.role === "user").slice(-3).reverse();
  for (const m of users) {
    const t = m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").toLowerCase();
    const forN = new RegExp(`\\bfor ${QTY}(?: people| persons?| of us)?\\b`).exec(t);
    if (forN) return Math.min(10, toQty(forN[1]));
    for (const mm of t.matchAll(new RegExp(`(?:^|[^₹\\w])${QTY}\\s+(?:x\\s+)?([a-z]+)`, "g"))) {
      const before = t.slice(0, mm.index).trimEnd();
      if (/\b(under|below|within|in|upto|up to|than|of|rs\.?)$/.test(before)) continue;
      if (NOT_FOOD.test(mm[2])) continue;
      const n = toQty(mm[1]);
      if (n >= 1) return Math.min(10, n);
    }
  }
  return null;
}
const toQty = (w: string) => (/^\d+$/.test(w) ? Number(w) : QTY_WORDS[w]);

// ---- filters only from the user's own words (eval v3, intent 5) -------------
// The model once divided the profile budget (₹400) by the quantity (10) and
// searched with max_price 40, so nothing came back. A price or time filter is
// kept only if the user said that number (or it is their chat limit); the
// profile budget is a warning, never a search filter (rule 5.3).

export function userNumbers(messages: UIMessage[]): Set<number> {
  const nums = new Set<number>();
  for (const m of messages) {
    if (m.role !== "user") continue;
    const t = m.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ");
    for (const n of t.match(/\d{1,6}/g) ?? []) nums.add(Number(n));
  }
  return nums;
}

export function onlyStatedFilters<T extends Record<string, unknown>>(input: T, said: Set<number>, limit: number | null): { input: T; dropped: string[] } {
  const out: Record<string, unknown> = { ...input };
  const dropped: string[] = [];
  for (const key of ["max_price", "max_eta_minutes"]) {
    const v = out[key];
    if (typeof v !== "number") continue;
    if (said.has(v) || (key === "max_price" && v === limit)) continue;
    delete out[key];
    dropped.push(`${key} ${v}`);
  }
  return { input: out as T, dropped };
}
