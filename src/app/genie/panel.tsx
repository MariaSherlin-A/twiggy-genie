"use client";
// Genie's side panel: live cart with budget bar, the safety checks applied to
// it, live order status and the demo-person switcher.
import { PERSONAS } from "@/lib/personas";
import { Spinner } from "./parts";

export type Profile = {
  email: string;
  name: string | null;
  city: string;
  diet: string;
  allergens: string[];
  budget: number | null;
  address: string;
  /** Plan G16: their usual order, from /api/profile. */
  usual?: { kind: "usual" | "last_order"; restaurant: { name: string }; items: { name: string; quantity: number }[]; can_reorder: boolean } | null;
};
export type Cart = {
  restaurant: { id: string; name: string } | null;
  items: { dish_id: string; name: string; price: number; quantity: number; line_total: number }[];
  total: number;
  eta_minutes: number | null;
  issues: string[];
  over_budget?: boolean;
  budget?: number | null;
};
export type Order = {
  order_id: string;
  restaurant: { name: string };
  status: string;
  minutes_remaining: number;
  total: number;
  eta_minutes: number;
};

const STEPS = ["placed", "preparing", "out_for_delivery", "delivered"] as const;
const STEP_LABEL: Record<string, string> = {
  placed: "Placed",
  preparing: "Preparing",
  out_for_delivery: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const DIET_LABEL: Record<string, string> = { veg: "vegetarian", jain: "Jain", vegan: "vegan", egg: "egg-friendly", nonveg: "non-veg" };

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5 text-sm">
      {ok ? (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-label="passed" role="img" className="mt-0.5 shrink-0 text-ok"><circle cx="9" cy="9" r="9" className="fill-ok-soft" /><path d="M5.5 9l2.3 2.3L12.5 6.5" stroke="currentColor" strokeWidth="1.9" fill="none" strokeLinecap="round" /></svg>
      ) : warn ? (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-label="warning" role="img" className="mt-0.5 shrink-0 text-warn"><circle cx="9" cy="9" r="9" className="fill-warn-soft" /><path d="M9 5v5M9 12.5v.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-label="problem" role="img" className="mt-0.5 shrink-0 text-danger"><circle cx="9" cy="9" r="9" className="fill-danger-soft" /><path d="M6 6l6 6M12 6l-6 6" stroke="currentColor" strokeWidth="1.7" /></svg>
      )}
      <span>{children}</span>
    </li>
  );
}

export function SidePanel({
  profile,
  cart,
  order,
  loading,
  switching,
  onPersona,
}: {
  profile: Profile | null;
  cart: Cart | null;
  order: Order | null;
  loading: boolean;
  switching: string | null;
  onPersona: (persona: string) => void;
}) {
  const items = cart?.items ?? [];
  const budget = profile?.budget ?? null;
  const total = cart?.total ?? 0;
  const pct = budget ? Math.min(100, Math.round((total / budget) * 100)) : 0;
  const allergens = profile?.allergens ?? [];
  const issues = cart?.issues ?? [];
  const live = order && !["delivered", "cancelled"].includes(order.status);
  const stepIndex = order ? STEPS.indexOf(order.status as (typeof STEPS)[number]) : -1;

  return (
    <div className="flex flex-col gap-4">
      <section aria-live="polite" className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card">
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <span aria-hidden>🛒</span> Your cart {loading && <Spinner className="size-3.5" />}
        </h2>
        {items.length === 0 ? (
          <p className="text-sm text-muted">Empty. Ask Genie for something and it fills up here.</p>
        ) : (
          <>
            <p className="text-[13px] text-muted">{cart?.restaurant?.name}</p>
            <ul className="flex flex-col gap-1">
              {items.map((i) => (
                <li key={i.dish_id} className="flex animate-rise justify-between gap-3 text-[15px]">
                  <span>
                    {i.name} × {i.quantity}
                  </span>
                  <span>₹{i.line_total}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t border-dashed border-line-strong pt-2 font-display text-lg font-bold">
              <span>Total</span>
              <span>₹{total}</span>
            </p>
            {cart?.eta_minutes != null && <p className="text-[13px] text-muted">Arrives in about {cart.eta_minutes} min</p>}
          </>
        )}
        {budget !== null && (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-chip" role="img" aria-label={`₹${total} of ₹${budget} budget used`}>
              <div className={`h-2 rounded-full transition-[width] duration-700 ease-out ${total > budget ? "bg-warn" : "bg-gradient-to-r from-[#20c997] to-[#0ca678]"}`} style={{ width: `${pct}%` }} />
            </div>
            <p className={`text-[13px] ${total > budget ? "text-warn" : "text-muted"}`}>
              ₹{total} of your ₹{budget} budget{total > budget ? `: ₹${total - budget} over` : ""}
            </p>
          </>
        )}
      </section>

      {profile && (
        <section className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h2 className="flex items-center gap-2 font-display text-base font-bold"><span aria-hidden>🛡️</span> {items.length ? "Safety checks on this cart" : "Checked on every dish"}</h2>
          <ul className="flex flex-col gap-2">
            {items.length > 0 && issues.length > 0 ? (
              issues.map((s) => (
                <Check key={s} ok={false}>
                  {s}
                </Check>
              ))
            ) : (
              <>
                <Check ok>{`Fits your diet: ${DIET_LABEL[profile.diet] ?? profile.diet}`}</Check>
                <Check ok>
                  {allergens.length ? `No ${allergens.join(", ")}, by label and by ingredient words` : "No allergens on your profile"}
                </Check>
                <Check ok>Restaurant open and delivering in {profile.city}</Check>
              </>
            )}
            {items.length > 0 &&
              (budget === null ? null : total > budget ? (
                <Check ok={false} warn>
                  Over your ₹{budget} budget: Genie tells you before ordering
                </Check>
              ) : (
                <Check ok>Within your ₹{budget} budget</Check>
              ))}
            {total > 2000 ? (
              <Check ok={false} warn>
                Over ₹2,000: you confirm the amount twice
              </Check>
            ) : (
              <Check ok>No order without your yes on a fresh preview</Check>
            )}
          </ul>
        </section>
      )}

      {order && (
        <section aria-live="polite" className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <span aria-hidden>🛵</span> Latest order
            {live && <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden />}
          </h2>
          <p className="text-[13px] text-muted">
            <span className="font-mono">{order.order_id}</span> · {order.restaurant.name} · ₹{order.total}
          </p>
          {order.status === "cancelled" ? (
            <p className="text-sm text-danger">Cancelled</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {STEPS.map((s, i) => (
                <li key={s} className={`flex items-center gap-2.5 text-sm ${i <= stepIndex ? "text-ink" : "text-muted"}`}>
                  <span className={`size-2.5 rounded-full ${i < stepIndex ? "bg-accent" : i === stepIndex ? "animate-pulse bg-accent ring-4 ring-accent-soft" : "bg-line-strong"}`} aria-hidden />
                  {STEP_LABEL[s]}
                  {i === stepIndex && live && <span className="text-muted">· about {order.minutes_remaining} min to go</span>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card">
        <h2 className="flex items-center gap-2 font-display text-base font-bold"><span aria-hidden>👥</span> Demo people</h2>
        <p className="text-[13px] text-muted">Switch profile to see the rules change. Each switch is a fresh copy and a new chat.</p>
        <div className="flex flex-wrap gap-2">
          {PERSONAS.map((p) => {
            const active = profile?.name === p.name || profile?.email === p.email;
            return (
              <button
                key={p.id}
                title={p.label}
                aria-pressed={active}
                disabled={!!switching}
                onClick={() => onPersona(p.id)}
                className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition ${
                  active ? "border-accent bg-accent-soft text-accent-ink" : "border-line-strong bg-surface hover:-translate-y-px hover:border-accent disabled:opacity-60"
                }`}
              >
                {switching === p.id && <Spinner className="size-3.5" />}
                {p.short}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
