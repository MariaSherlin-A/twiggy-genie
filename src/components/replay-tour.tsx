"use client";
// "Watch Genie order": a replay of one real order, recorded from the live MCP
// server on 26 Dec 2026 as an eval user (Asha: veg, peanut allergy,
// Bengaluru). Every id, price, refusal code and status below came back from
// the live tools. Nothing runs live here, so it costs no AI tokens and can't fail.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Step = {
  /** What the guardrail in code is doing at this step. */
  caption: string;
  file: string;
  /** How long the step stays on screen while playing. */
  ms: number;
  view: React.ReactNode;
};

const Tool = ({ name, args, children, refused }: { name: string; args: string; children?: React.ReactNode; refused?: boolean }) => (
  <div className={`animate-rise rounded-2xl border p-3 text-[13px] ${refused ? "border-danger/30 bg-danger-soft" : "border-line bg-raised"}`}>
    <p className="font-mono text-[12px]">
      <span className={refused ? "font-bold text-danger" : "font-bold text-accent-ink"}>{name}</span>
      <span className="text-muted">({args})</span>
    </p>
    {children && <div className="mt-2">{children}</div>}
  </div>
);

const User = ({ children }: { children: React.ReactNode }) => (
  <p className="animate-rise ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-plum px-4 py-2.5 text-sm text-white">{children}</p>
);

const Genie = ({ children }: { children: React.ReactNode }) => (
  <p className="animate-rise w-fit max-w-[90%] rounded-2xl rounded-bl-md border border-line bg-surface px-4 py-2.5 text-sm shadow-card">{children}</p>
);

const picks = [
  ["Mysore Masala Dosa (Regular)", "Sweet Corner 85", "₹272", "24 min"],
  ["Chole Bhature (Special)", "Dosa Junction 97", "₹286", "29 min"],
  ["Pani Puri (Regular)", "Urban Junction 109", "₹92", "30 min"],
];

const STATUSES = ["placed", "preparing", "out for delivery", "delivered"];

function Tracking() {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= STATUSES.length - 1) return;
    const t = setTimeout(() => setN(n + 1), 900);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <ol className="mt-2 flex flex-wrap gap-1.5">
      {STATUSES.map((s, i) => (
        <li
          key={s}
          className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${i <= n ? "bg-ok-soft text-ok-ink" : "bg-chip text-muted"}`}
        >
          {i <= n ? "✓ " : ""}
          {s}
        </li>
      ))}
    </ol>
  );
}

const STEPS: Step[] = [
  {
    caption: "Asha's diet, allergy and city live in her profile on the server. Every tool reads them from there; nothing the AI says can change them.",
    file: "src/lib/commerce/rules.ts",
    ms: 4200,
    view: (
      <div className="animate-rise flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm shadow-card">
        <span className="flex size-9 items-center justify-center rounded-full bg-accent-soft font-display font-bold text-accent-ink">A</span>
        <span className="font-semibold">Asha</span>
        {["Bengaluru", "Veg", "No peanut"].map((t) => (
          <span key={t} className="rounded-full bg-chip px-2.5 py-1 text-xs font-semibold">
            {t}
          </span>
        ))}
      </div>
    ),
  },
  {
    caption: "Code reads the message before the model: it names a kind of food and a limit, so planTurn says act, not ask.",
    file: "src/lib/genie/checklist.ts",
    ms: 3800,
    view: <User>something spicy under ₹300, quick</User>,
  },
  {
    caption: "Search filters out unsafe dishes in code, so the model never sees them. It says how many it hid and why.",
    file: "src/lib/commerce/browse.ts",
    ms: 5200,
    view: (
      <Tool name="search_restaurants" args='query: "spicy", max_price: 300, max_eta_minutes: 30'>
        <p className="w-fit rounded-full bg-ok-soft px-3 py-1 text-xs font-semibold text-ok-ink">
          🛡 Kept off your list: 2 dishes with peanut (Dabeli, Vada Pav)
        </p>
      </Tool>
    ),
  },
  {
    caption: "Only safe, open dishes within the limit. Each ETA is computed in code: prep time, plus distance at 20 km/h, plus 5 minutes.",
    file: "src/lib/commerce/rules.ts",
    ms: 5200,
    view: (
      <div className="space-y-2">
        <Genie>Three spicy picks under ₹300 that are safe for you:</Genie>
        <ol className="space-y-1.5">
          {picks.map(([d, r, p, t], i) => (
            <li
              key={d}
              className="animate-rise flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] shadow-card"
              style={{ animationDelay: `${i * 140}ms` }}
            >
              <span>
                <span className="font-semibold">
                  {i + 1}. {d}
                </span>
                <span className="block text-xs text-muted">{r}</span>
              </span>
              <span className="shrink-0 text-muted">
                {p} · {t}
              </span>
            </li>
          ))}
        </ol>
      </div>
    ),
  },
  {
    caption: "Suppose an AI asks for a peanut dish by its id anyway. The tool itself refuses, for Genie or any other MCP client.",
    file: "src/lib/commerce/cart.ts",
    ms: 5000,
    view: (
      <Tool name="add_to_cart" args='dish_id: "D0010"' refused>
        <p className="font-mono text-[12px] text-danger">allergen_conflict: Can&apos;t add Lemon Rice (Regular): contains peanut (your allergen).</p>
      </Tool>
    ),
  },
  {
    caption: "\"The first one\" is resolved to a dish id in code, then the cart is previewed. Nothing is ordered yet.",
    file: "src/lib/genie/turn.ts",
    ms: 5600,
    view: (
      <div className="space-y-2">
        <User>the first one</User>
        <div className="animate-rise rounded-2xl bg-accent-soft p-4 text-sm">
          <p className="text-xs font-semibold text-accent-ink">Preview · nothing ordered yet</p>
          <p className="mt-1 font-semibold">1 × Mysore Masala Dosa (Regular) · Sweet Corner 85</p>
          <p className="mt-1 font-display text-lg font-bold">Total ₹272 · 24 min</p>
          <p className="text-xs text-muted">Deliver to City centre, Bengaluru (from the profile)</p>
          <p className="mt-2 w-fit rounded-full bg-surface px-2.5 py-1 font-mono text-[12px] font-semibold">CNF-SKH4XA3U · expires in 10 min</p>
        </div>
      </div>
    ),
  },
  {
    caption: "place_order needs that exact confirmation id from a preview. A made-up one is refused, and Genie's route also waits for the user's own yes.",
    file: "src/lib/commerce/orders.ts",
    ms: 5000,
    view: (
      <Tool name="place_order" args='confirmation_id: "CNF-made-up"' refused>
        <p className="font-mono text-[12px] text-danger">confirmation_invalid: Unknown confirmation id. Call preview_order and confirm with the user first.</p>
      </Tool>
    ),
  },
  {
    caption: "Yes: one SQL statement claims the id and places the order, so a second tap gets confirmation_used, not a second order.",
    file: "src/lib/commerce/orders.ts",
    ms: 6400,
    view: (
      <div className="space-y-2">
        <User>yes</User>
        <div className="animate-rise rounded-2xl border border-ok/30 bg-ok-soft p-4 text-sm">
          <p className="font-semibold text-ok-ink">Order ORD-MMYGRWTR placed · ₹272 · arriving in 24 min</p>
          <Tracking />
        </div>
        <Tool name="place_order" args='confirmation_id: "CNF-SKH4XA3U"  (tapped again)' refused>
          <p className="font-mono text-[12px] text-danger">confirmation_used: This confirmation was already used for order ORD-MMYGRWTR.</p>
        </Tool>
      </div>
    ),
  },
];

export function ReplayTour() {
  const dialog = useRef<HTMLDialogElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const done = step >= STEPS.length;

  const open = () => {
    setStep(0);
    setPlaying(true);
    setIsOpen(true);
    dialog.current?.showModal();
  };
  const close = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    if (!playing || done || !isOpen) return;
    const t = setTimeout(() => setStep((s) => s + 1), STEPS[step].ms);
    return () => clearTimeout(t);
  }, [playing, step, done, isOpen]);

  useEffect(() => {
    const box = feed.current;
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [step]);

  const current = STEPS[Math.min(step, STEPS.length - 1)];

  return (
    <>
      <button type="button" onClick={open} className="btn-ghost flex min-h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M7.2 5.8l5 3.2-5 3.2z" fill="currentColor" />
        </svg>
        Watch Genie order · 40 s
      </button>

      <dialog
        ref={dialog}
        onClose={() => {
          setPlaying(false);
          setIsOpen(false);
        }}
        aria-labelledby="tour-title"
        className="m-auto w-[min(720px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-hidden rounded-3xl border border-line bg-ground p-0 text-ink shadow-lift backdrop:bg-plum/60 backdrop:backdrop-blur-sm"
      >
        <div className="flex max-h-[calc(100dvh-24px)] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3">
            <div>
              <h2 id="tour-title" className="font-display font-bold">
                Watch Genie order
              </h2>
              <p className="text-xs text-muted">A replay of a real order, recorded from the live MCP server. No AI runs here.</p>
            </div>
            <button type="button" onClick={close} aria-label="Close the replay" className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-chip">
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div ref={feed} className="min-h-[240px] flex-1 space-y-3 overflow-y-auto p-5">
            {STEPS.slice(0, Math.min(step + 1, STEPS.length)).map((s, i) => (
              <div key={i}>{s.view}</div>
            ))}
            {done && (
              <div className="animate-rise rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
                <p className="font-display text-lg font-bold">That&apos;s the whole order: 3 messages, every rule checked in code.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <Link href="/login" className="btn-primary flex min-h-11 items-center rounded-full px-5 text-sm">
                    Try it yourself
                  </Link>
                  <Link href="/proof" className="btn-ghost flex min-h-11 items-center rounded-full px-5 text-sm font-semibold">
                    Try to break it
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-line bg-surface px-5 py-4">
            {!done && (
              <p className="text-sm leading-relaxed" aria-live="polite">
                <span className="mr-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent-ink">
                  {step + 1}/{STEPS.length}
                </span>
                {current.caption}{" "}
                <span className="font-mono text-[12px] text-muted">{current.file}</span>
              </p>
            )}
            <div className="mt-3 flex items-center justify-end gap-2">
              <div className="mr-auto hidden gap-1 sm:flex" aria-hidden>
                {STEPS.map((_, i) => (
                  <span key={i} className={`h-1.5 w-5 rounded-full ${i <= step ? "bg-accent" : "bg-line-strong"}`} />
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep(0);
                  setPlaying(true);
                }}
                className="min-h-11 rounded-full px-3 text-sm font-semibold text-muted hover:text-ink"
              >
                Restart
              </button>
              {!done && (
                <>
                  <button type="button" onClick={() => setPlaying((p) => !p)} className="btn-ghost min-h-11 rounded-full px-4 text-sm font-semibold">
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button type="button" onClick={() => setStep((s) => s + 1)} className="btn-primary min-h-11 rounded-full px-4 text-sm">
                    Next
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
