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
