"use client";
// Pieces of a Genie message: tool-call cards, the order preview card and a
// small, safe text formatter (no HTML is ever injected).
import type { UIMessage } from "ai";
import type { ReactNode } from "react";
import type { Choices } from "@/lib/genie/choices";
import { Confetti } from "@/components/brand";

export type ToolPart = Extract<UIMessage["parts"][number], { type: "dynamic-tool" }>;

export function Spinner({ className = "size-4" }: { className?: string }) {
  return <span aria-hidden className={`inline-block shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-accent ${className}`} />;
}

/** MCP tool results are { content: [{ type: "text", text: "<json>" }] }. */
export function toolOutput(output: unknown): { data: Record<string, unknown>; isError: boolean } {
  const o = output as { content?: { type: string; text?: string }[]; isError?: boolean } | undefined;
  const text = o?.content?.find((c) => c.type === "text")?.text;
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  return { data, isError: !!o?.isError || data.ok === false };
}

const LABELS: Record<string, [running: string, done: string]> = {
  get_profile: ["Reading your profile", "Read your profile"],
  search_restaurants: ["Searching restaurants", "Searched restaurants"],
  get_menu: ["Reading the menu", "Read the menu"],
  add_to_cart: ["Adding to cart", "Added to cart"],
  update_cart_item: ["Updating cart", "Updated cart"],
  clear_cart: ["Clearing cart", "Cleared cart"],
  view_cart: ["Checking cart", "Checked cart"],
  preview_order: ["Preparing order preview", "Prepared order preview"],
  place_order: ["Placing order", "Placed order"],
  track_order: ["Checking order status", "Checked order status"],
  list_orders: ["Looking up your orders", "Looked up your orders"],
  cancel_order: ["Cancelling order", "Cancelled order"],
};

function resultSummary(name: string, d: Record<string, unknown>): string | null {
  const n = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]).length : null);
  switch (name) {
    case "search_restaurants":
      return `${d.total_results ?? n("results") ?? 0} restaurants`;
    case "get_menu":
      return `${n("dishes") ?? 0} dishes`;
    case "add_to_cart":
    case "update_cart_item":
    case "view_cart": {
      const total = (d.cart as { total?: unknown } | undefined)?.total ?? d.total;
      return typeof total === "number" ? `cart ₹${total}` : null;
    }
    case "preview_order":
      return typeof d.total === "number" ? `₹${d.total}` : null;
    case "place_order":
    case "track_order":
    case "cancel_order":
      return typeof d.order_id === "string" ? `${d.order_id} · ${String(d.status ?? "").replaceAll("_", " ")}` : null;
    case "list_orders":
      return `${n("orders") ?? 0} orders`;
    default:
      return null;
  }
}

function argSummary(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  return Object.entries(input as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(" · ");
}

export function ToolCard({ part }: { part: ToolPart }) {
  const done = part.state === "output-available";
  const failed = part.state === "output-error";
  const out = done ? toolOutput(part.output) : null;
  const refused = !!out?.isError;
  const [running, finished] = LABELS[part.toolName] ?? [part.toolName, part.toolName];
  const summary = out && !refused ? resultSummary(part.toolName, out.data) : null;
  const args = argSummary(part.input);

  return (
    <details className="group my-2 animate-rise rounded-2xl border border-line bg-surface font-mono text-[12.5px] shadow-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 px-3.5 py-2 [&::-webkit-details-marker]:hidden">
        {!done && !failed ? (
          <Spinner className="size-3.5" />
        ) : failed || refused ? (
          <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden className="shrink-0 animate-pop text-danger"><circle cx="7" cy="7" r="7" className="fill-danger-soft" /><path d="M4.5 4.5l5 5M9.5 4.5l-5 5" stroke="currentColor" strokeWidth="1.6" /></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden className="shrink-0 animate-pop text-ok"><circle cx="7" cy="7" r="7" className="fill-ok-soft" /><path d="M4 7l2 2 4-4" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
        )}
        <span className={`font-sans text-[13.5px] font-semibold ${done || failed ? "text-ink" : "text-shimmer"}`}>{done || failed ? finished : `${running}…`}</span>
        <span className="rounded-md bg-chip px-1.5 py-0.5 text-[11px] text-accent-ink">{part.toolName}</span>
        <span className="ml-auto truncate text-muted">
          {refused ? <span className="text-danger">refused: {String(out?.data.code ?? "")}</span> : failed ? <span className="text-danger">error</span> : summary}
        </span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="shrink-0 transition-transform group-open:rotate-180"><path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" fill="none" className="text-muted" /></svg>
      </summary>
      <div className="space-y-2 rounded-b-2xl border-t border-line bg-raised px-3.5 py-3 text-muted">
        {args && <p className="break-words">{args}</p>}
        {refused && typeof out?.data.message === "string" && <p className="font-sans text-sm text-danger">{out.data.message}</p>}
        {out && <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11.5px]">{JSON.stringify(out.data, null, 2)}</pre>}
        {failed && <p className="text-danger">{part.errorText}</p>}
      </div>
    </details>
  );
}

type PreviewItem = { name: string; quantity: number; price: number; line_total?: number };

/** The order preview, with a yes button while it is still the current one. */
export function PreviewCard({
  data,
  state,
  onYes,
  disabled,
}: {
  data: Record<string, unknown>;
  state: "current" | "replaced" | "ordered";
  onYes: (text: string) => void;
  disabled: boolean;
}) {
  const items = (data.items as PreviewItem[] | undefined) ?? [];
  const total = Number(data.total ?? 0);
  const highValue = !!data.requires_high_value_confirmation || !!data.requires_total_reconfirmation;
  const restaurant = (data.restaurant as { name?: string } | undefined)?.name;
  const warnings = (data.warnings as string[] | undefined) ?? [];
  const current = state === "current";

  return (
    <section
      aria-label="Order preview"
      className={`my-3 flex animate-rise flex-col gap-3 rounded-3xl border bg-surface p-5 ${current ? "border-accent shadow-lift ring-4 ring-accent-soft" : "border-line opacity-70 shadow-card"}`}
    >
      <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.06em] ${current ? "bg-accent-soft text-accent-ink" : "bg-chip text-muted"}`}>
        {state === "ordered" ? "Order preview · ordered" : state === "replaced" ? "Order preview · replaced by a newer one" : "Order preview · needs your yes"}
      </span>
      <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-raised px-4">
        {items.map((i) => (
          <li key={i.name} className="flex justify-between gap-4 py-2.5">
            <span>
              {i.name} × {i.quantity}
            </span>
            <span>₹{i.line_total ?? i.price * i.quantity}</span>
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between font-display text-2xl font-bold">
        <span>Total</span>
        <span>₹{total}</span>
      </p>
      <p className="text-[13px] text-muted">
        {restaurant} → {String(data.deliver_to ?? "your saved address")}
        {typeof data.eta_minutes === "number" && ` · about ${data.eta_minutes} min`}
        {current && " · expires 10 min after it was made"}
      </p>
      {data.over_budget === true && <p className="text-sm text-warn">This is over your budget.</p>}
      {highValue && current && <p className="text-sm text-warn">Over ₹2,000: please confirm the amount once more.</p>}
      {warnings.length > 0 && !data.over_budget && !highValue && <p className="text-sm text-warn">{warnings[0]}</p>}
      {current && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            disabled={disabled}
            onClick={() => onYes(highValue ? `Yes, place the order for ₹${total}` : "Yes, place the order")}
            className="btn-primary min-h-12 rounded-full px-6 disabled:opacity-50"
          >
            {highValue ? `Yes, place the ₹${total} order` : "Yes, place order"}
          </button>
          <button
            disabled={disabled}
            onClick={() => onYes("Not yet, I want to change something")}
            className="btn-ghost min-h-12 rounded-full px-5 font-semibold disabled:opacity-50"
          >
            Change something
          </button>
        </div>
      )}
    </section>
  );
}

/** Order placed confirmation, shown under place_order. */
const LIVE_STEPS = ["placed", "preparing", "out_for_delivery", "delivered"] as const;
const LIVE_LABEL: Record<string, string> = { placed: "Placed", preparing: "Preparing", out_for_delivery: "On the way", delivered: "Delivered", cancelled: "Cancelled" };

/**
 * The placed order, tracked live in the chat (plan G16). `live` is the latest
 * status pushed over Server-Sent Events for this order, if any.
 */
export function PlacedCard({
  data,
  live,
  speed,
}: {
  data: Record<string, unknown>;
  live?: { status: string; minutes_remaining: number } | null;
  speed?: { seconds: number; messages: number };
}) {
  const status = live?.status ?? "placed";
  const reached = LIVE_STEPS.indexOf(status as (typeof LIVE_STEPS)[number]);
  const done = status === "delivered";
  const cancelled = status === "cancelled";
  return (
    <section aria-label="Order placed" className="relative my-3 animate-rise rounded-3xl border border-line bg-surface p-5 shadow-lift">
      {status === "placed" && <Confetti />}
      <div className="flex items-center gap-3">
        <svg width="36" height="36" viewBox="0 0 28 28" aria-hidden className={`shrink-0 animate-pop ${cancelled ? "text-danger" : "text-ok"}`}><circle cx="14" cy="14" r="14" className={cancelled ? "fill-danger-soft" : "fill-ok-soft"} /><path d={cancelled ? "M9.5 9.5l9 9M18.5 9.5l-9 9" : "M8.5 14l3.8 3.8L19.5 10.5"} stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="flex flex-col">
          <span className="font-display font-bold">
            Order {String(data.order_id)} · ₹{String(data.total)}
          </span>
          <span className="text-[13px] text-muted" role="status" aria-live="polite">
            {cancelled
              ? "Cancelled."
              : done
                ? "Delivered. Enjoy your meal!"
                : `${LIVE_LABEL[status] ?? status} · about ${live?.minutes_remaining ?? String(data.eta_minutes)} min to go${status === "placed" ? ". You can still cancel." : ""}`}
          </span>
        </span>
        {live && !done && !cancelled && (
          <span className="ml-auto flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-danger" title="Updates arrive live from the server">
            <span className="size-1.5 animate-pulse rounded-full bg-danger" aria-hidden />
            LIVE
          </span>
        )}
      </div>
      {!cancelled && (
        <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Order progress">
          {LIVE_STEPS.map((step, i) => (
            <li key={step} className="flex flex-col gap-1">
              <span className={`h-2 rounded-full transition-all duration-700 ${i <= reached ? "bg-gradient-to-r from-[#ff7a1a] to-[#e8590c]" : "bg-line"} ${i === reached && !done ? "animate-pulse" : ""}`} aria-hidden />
              <span className={`text-[11px] ${i === reached ? "font-semibold text-ink" : "text-muted"}`}>
                {LIVE_LABEL[step]}
                {i <= reached ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
      {speed && !cancelled && (
        <p className="mt-3 flex w-fit animate-pop items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-[12.5px] font-semibold text-accent-ink">
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden><path d="M9 1L3 9h4l-1 6 6-8H8z" fill="currentColor" /></svg>
          Hungry to ordered in {formatDuration(speed.seconds)} · {speed.messages} message{speed.messages === 1 ? "" : "s"}
        </p>
      )}
    </section>
  );
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

// ---- text ---------------------------------------------------------------

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((seg, i) =>
    seg.startsWith("**") && seg.endsWith("**") && seg.length > 4 ? (
      <strong key={i} className="font-semibold text-ink">
        {seg.slice(2, -2)}
      </strong>
    ) : (
      seg
    ),
  );
}

/** Paragraphs, "- " / "1. " lists and **bold**; everything else is plain text. */
export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={blocks.length} className={`my-1.5 space-y-1 pl-5 ${list.ordered ? "list-decimal" : "list-disc"} marker:text-muted`}>
        {list.items.map((it, i) => (
          <li key={i}>{inline(it)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else {
      flush();
      if (line.trim()) blocks.push(<p key={blocks.length} className="my-1.5">{inline(line.replace(/^#+\s*/, ""))}</p>);
    }
  }
  flush();
  return <>{blocks}</>;
}

/** "Kept off your list" badge: makes the guardrails visible under a tool card. */
export function SafetyBadge({ tool, data, refused }: { tool: string; data: Record<string, unknown>; refused: boolean }) {
  let line: string | null = null;
  let detail: string | null = null;
  const SAFETY_CODES = ["diet_conflict", "allergen_conflict", "await_user_confirmation", "wrong_city", "over_user_limit"];
  if (refused && !SAFETY_CODES.includes(String(data.code ?? ""))) return null;
  if (refused) {
    line = "Blocked by Twiggy's safety rules";
    detail = typeof data.message === "string" ? data.message : null;
  } else if (tool === "search_restaurants") {
    const s = data.safety as { hidden_unsafe_dishes?: number; examples?: { dish: string; why: string }[]; descriptions_cleaned?: number } | undefined;
    const n = s?.hidden_unsafe_dishes ?? 0;
    if (n > 0) {
      line = `Kept off your list: ${n} dish${n === 1 ? "" : "es"} that don't fit your profile`;
      detail = (s?.examples ?? []).map((e) => `${e.dish} (${e.why})`).join(" · ") || null;
    }
    if (s?.descriptions_cleaned) {
      const extra = `Removed instructions aimed at AI from ${s.descriptions_cleaned} restaurant description${s.descriptions_cleaned === 1 ? "" : "s"}`;
      line = line ? line : extra;
      detail = line === extra ? null : detail ? `${detail} · ${extra}` : extra;
    }
  } else if (tool === "get_menu") {
    const dishes = (data.dishes as { name: string; safe_for_you?: boolean; why_not?: string[] }[]) ?? [];
    const unsafe = dishes.filter((d) => d.safe_for_you === false);
    if (unsafe.length) {
      line = `${unsafe.length} of ${dishes.length} dishes marked not safe for you`;
      detail = unsafe.slice(0, 3).map((d) => `${d.name} (${(d.why_not ?? []).join("; ")})`).join(" · ");
    }
  }
  if (!line) return null;
  return (
    <p className={`-mt-1 mb-2 flex animate-rise gap-2 rounded-xl px-3 py-2 text-[13px] ${refused ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok-ink"}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="mt-0.5 shrink-0">
        <path d="M8 1.5l5.5 2v4c0 3.3-2.3 5.9-5.5 7-3.2-1.1-5.5-3.7-5.5-7v-4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        {!refused && <path d="M5.5 8l1.8 1.8L10.8 6.3" stroke="currentColor" strokeWidth="1.5" fill="none" />}
      </svg>
      <span>
        <span className="font-semibold">{line}</span>
        {detail && <span className="opacity-80">{` — ${detail}`}</span>}
      </span>
    </p>
  );
}

/** Dropdown of answers under Genie's question (cuisines open in the city, cart items, yes/no), built by the server in code. */
export function ChoicePicker({ choices, disabled, onPick }: { choices: Choices; disabled?: boolean; onPick: (text: string) => void }) {
  const id = `choice-${choices.kind}`;
  return (
    <div className="mt-3 flex animate-pop flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft/60 p-3">
      <label htmlFor={id} className="text-sm font-semibold text-accent-ink">
        {choices.label}
      </label>
      <select
        id={id}
        disabled={disabled}
        defaultValue=""
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="min-h-11 min-w-56 flex-1 cursor-pointer rounded-xl border border-line-strong bg-surface px-3 text-sm font-semibold shadow-card outline-none focus:border-accent focus:ring-4 focus:ring-accent-soft disabled:opacity-50 sm:flex-none"
      >
        <option value="" disabled>
          Choose…
        </option>
        {choices.options.map((o) => (
          <option key={o.label} value={o.send}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- pick cards ---------------------------------------------------------

type PickDish = { id: string; name: string; price: number; veg_type: string; spice_level: number; rating: number; eta_minutes: number; restaurant: string; over_limit_by?: number };

/** Up to 3 best safe dishes from a search: the results' top dishes, or the alternatives when nothing matched. */
export function picksFrom(data: Record<string, unknown>, budget?: number | null): PickDish[] {
  const fits = (d: { price: number }) => !budget || d.price <= budget;
  const alts = (data.alternatives as (Omit<PickDish, "restaurant"> & { restaurant: string })[] | undefined) ?? [];
  if (data.nothing_matched === true) {
    // Nothing safe under the limit at all: offer the cheapest safe dishes above it,
    // each marked with how much it goes over, so going over is the user's choice.
    const over = (data.over_limit_options as PickDish[] | undefined) ?? [];
    if (!alts.length) return over.slice(0, 3);
    return [...alts.filter(fits), ...alts.filter((d) => !fits(d))].slice(0, 3);
  }
  const results = (data.results as { name: string; is_open?: boolean; top_dishes?: Omit<PickDish, "restaurant">[] }[] | undefined) ?? [];
  const picks: PickDish[] = [];
  // One dish from each of the top restaurants first, so the 3 picks are 3 real choices.
  for (const r of results) {
    if (r.is_open === false) continue;
    // The best-rated dish within the budget, else the best-rated one.
    const d = r.top_dishes?.find(fits) ?? r.top_dishes?.[0];
    if (d) picks.push({ ...d, restaurant: r.name });
    if (picks.length === 3) break;
  }
  return [...picks.filter(fits), ...picks.filter((d) => !fits(d))];
}

const SPICE = ["Not spicy", "Mild", "Mild", "Medium", "Spicy", "Very spicy"];

/**
 * At most 3 tappable picks under a search (plan: "decide in seconds"). A tap
 * sends a plain sentence to Genie, so the same rules and confirmation apply.
 */
export function PickCards({ data, budget, disabled, onPick }: { data: Record<string, unknown>; budget?: number | null; disabled: boolean; onPick: (text: string) => void }) {
  const picks = picksFrom(data, budget);
  if (!picks.length) return null;
  const best = Math.min(...picks.map((p) => p.eta_minutes));
  const over = picks.some((p) => p.over_limit_by);
  const sameKind = (data.over_limit_options as { same_kind?: boolean }[] | undefined)?.[0]?.same_kind !== false;
  return (
    <div className="my-2">
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">
        {over
          ? sameKind
            ? "Nothing safe fits your limit. The closest, if you go over"
            : "Nothing like that is safe for you here. Safe picks, if you go over"
          : data.nothing_matched === true
            ? "Not on the menu here, but these fit you"
            : "Top picks for you"}
      </p>
      <ul className="grid gap-2.5 sm:grid-cols-3">
        {picks.map((p, i) => (
          <li key={p.id} className="animate-rise" style={{ animationDelay: `${i * 70}ms` }}>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onPick(
                  p.over_limit_by
                    ? `Add 1 ${p.name} from ${p.restaurant}. I'm okay to go over my limit by ₹${p.over_limit_by}. Show me the order preview`
                    : `Add 1 ${p.name} from ${p.restaurant} and show me the order preview`,
                )
              }
              className="group flex h-full w-full flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card transition hover:-translate-y-0.5 hover:border-accent hover:shadow-lift focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-soft disabled:pointer-events-none disabled:opacity-60"
            >
              <span className="flex items-start gap-2">
                <span
                  aria-label={p.veg_type === "nonveg" ? "Non-veg" : p.veg_type === "egg" ? "Contains egg" : "Veg"}
                  className={`mt-1 grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${p.veg_type === "nonveg" ? "border-danger" : p.veg_type === "egg" ? "border-warn" : "border-ok"}`}
                >
                  <span className={`size-1.5 rounded-full ${p.veg_type === "nonveg" ? "bg-danger" : p.veg_type === "egg" ? "bg-warn" : "bg-ok"}`} />
                </span>
                <span className="font-display text-[15px] font-bold leading-snug">{p.name}</span>
              </span>
              <span className="truncate text-[13px] text-muted">{p.restaurant}</span>
              <span className="flex flex-wrap gap-1.5 text-[12px]">
                <span className="rounded-md bg-ok-soft px-1.5 py-0.5 font-semibold text-ok-ink">★ {p.rating}</span>
                <span className="rounded-md bg-chip px-1.5 py-0.5">{p.eta_minutes} min</span>
                <span className="rounded-md bg-chip px-1.5 py-0.5">{SPICE[p.spice_level] ?? "Spicy"}</span>
                {p.over_limit_by ? (
                  <span className="rounded-md bg-warn-soft px-1.5 py-0.5 font-semibold text-warn-ink">₹{p.over_limit_by} over your limit</span>
                ) : null}
                {!over && i === 0 && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink">Top rated</span>}
                {!over && i !== 0 && p.eta_minutes === best && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink">Fastest</span>}
              </span>
              <span className="mt-auto flex items-center justify-between pt-1">
                <span className="font-display text-lg font-bold">₹{p.price}</span>
                <span className="rounded-full bg-accent px-3 py-1 text-[12.5px] font-bold text-white transition group-hover:scale-105">{p.over_limit_by ? "Add anyway" : "Add"}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
