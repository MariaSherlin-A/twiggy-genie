// Home page (Saffron Pro design): what Genie is, a peek at a real exchange,
// and the two ways in (chat here, or connect your own AI assistant).
import Link from "next/link";
import { Backdrop, Wordmark } from "@/components/brand";
import { ExplainPanel } from "@/components/explain-panel";
import { ReplayTour } from "@/components/replay-tour";

// From the full 40-intent eval run and the test suite (README, "Report card").
const proof = [
  { value: "0", label: "safety violations across all 40 dataset intents" },
  { value: "39/40", label: "intents passed end to end, graded by code, on a small free 4B model (40/40 counting the one impossible request)" },
  { value: "3,000", label: "real dishes, each checked against your diet and allergies before you see it" },
  { value: "313", label: "automated tests on every change, plus 38 live attacks on /proof" },
];

const features = [
  {
    title: "Safe by design",
    detail: "Diet, allergens, city and budget are checked in code at every step. Unsafe dishes never reach your cart.",
    icon: (
      <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM8.5 12l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    ),
    tint: "bg-ok-soft text-ok-ink",
  },
  {
    title: "Nothing without your yes",
    detail: "Genie shows a preview with the total first. Orders above ₹2,000 need a second yes.",
    icon: <path d="M5 12.5l4 4L19 7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    tint: "bg-accent-soft text-accent-ink",
  },
  {
    title: "Any AI assistant",
    detail: "The same tools work in Claude Desktop, Cursor or any MCP client, with your own token.",
    icon: (
      <path d="M9 15l6-6M8 11l-2 2a3 3 0 004 4l2-2M16 13l2-2a3 3 0 00-4-4l-2 2" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    ),
    tint: "bg-[#f3f0ff] text-[#5f3dc4]",
  },
  {
    title: "Live tracking",
    detail: "Watch your order go from placed to delivered, updated live in the chat.",
    icon: <path d="M3 12h4l2-5 4 10 2-5h6" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    tint: "bg-danger-soft text-danger",
  },
];

const steps = [
  { n: "1", title: "Say what you feel like", detail: "Type, speak, or pick a cuisine. Hinglish works too: \u201cdo paneer roll, kam spicy\u201d." },
  { n: "2", title: "Genie finds what fits you", detail: "Only dishes that match your diet, allergies, city and budget, with ETA and price." },
  { n: "3", title: "Check the preview, say yes", detail: "Then follow it live, from the kitchen to your door." },
];

export default function Home() {
  return (
    <div className="relative flex flex-1 flex-col">
      <Backdrop />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 md:px-8">
        <Wordmark />
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/proof" className="flex min-h-11 items-center rounded-full px-4 font-semibold text-muted hover:text-ink">
            Try to break it
          </Link>
          <Link href="/connect" className="hidden min-h-11 items-center rounded-full px-4 font-semibold text-muted hover:text-ink sm:flex">
            For AI assistants
          </Link>
          <Link href="/login" className="btn-ghost flex min-h-11 items-center rounded-full px-5 font-semibold">
            Log in
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-20 px-5 pb-20 pt-6 md:px-8 md:pt-14">
        <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
          <div className="animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1.5 text-xs font-semibold text-accent-ink shadow-card backdrop-blur">
              <span className="size-2 animate-pulse rounded-full bg-ok" aria-hidden /> Your food-ordering genie, with guardrails
            </p>
            <h1 className="mt-6 font-display text-[40px] font-bold leading-[1.08] tracking-tight md:text-6xl">
              Tell Genie what you&apos;re craving. <span className="brand-gradient-text">It orders it, safely.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Genie searches real menus for dishes that fit your diet, allergies and budget, shows you the total, and orders only when you say yes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login" className="btn-primary flex min-h-12 items-center gap-2 rounded-full px-6 text-[15px]">
                Start ordering
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d="M4 9h10M10 5l4 4-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <ReplayTour />
            </div>
            <p className="mt-4 text-sm text-muted">
              One click with a demo person. No sign-up needed. Or{" "}
              <Link href="/connect" className="inline-block py-2 font-semibold text-accent-ink underline-offset-2 hover:underline">
                connect your own AI assistant
              </Link>
              .
            </p>
          </div>

          {/* A peek at a real exchange (static illustration of the chat). */}
          <div aria-hidden className="relative animate-rise [animation-delay:120ms]">
            <div className="absolute -inset-4 -z-10 rounded-[32px] bg-gradient-to-br from-[#ffd8b5] via-[#ffe9f0] to-[#d9f7ea] opacity-80 blur-xl" />
            <div className="rounded-3xl border border-line bg-surface p-5 shadow-lift">
              <div className="flex items-center gap-2 border-b border-line pb-3">
                <span className="size-2.5 rounded-full bg-[#ff6b6b]" />
                <span className="size-2.5 rounded-full bg-[#ffd43b]" />
                <span className="size-2.5 rounded-full bg-[#51cf66]" />
                <span className="ml-2 text-xs font-semibold text-muted">Genie · Asha, veg, no peanuts · Bengaluru</span>
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-plum px-4 py-2.5 text-white">something spicy under ₹300, quick</p>
                <p className="w-fit rounded-full bg-ok-soft px-3 py-1 text-xs font-semibold text-ok-ink">🛡 Kept off your list: 2 dishes with peanut</p>
                <div className="space-y-2 rounded-2xl border border-line bg-raised p-3">
                  {[
                    ["Mysore Masala Dosa", "₹272", "24 min"],
                    ["Chole Bhature", "₹286", "29 min"],
                    ["Pani Puri", "₹92", "30 min"],
                  ].map(([d, p, t], i) => (
                    <div key={d} className="flex items-center justify-between rounded-xl bg-surface px-3 py-2 shadow-card animate-rise" style={{ animationDelay: `${400 + i * 150}ms` }}>
                      <span className="font-semibold">{d}</span>
                      <span className="text-muted">
                        {p} · {t}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-accent-soft px-4 py-3">
                  <span>
                    <span className="block text-xs text-accent-ink">Preview · nothing ordered yet</span>
                    <span className="font-display font-bold">Total ₹272</span>
                  </span>
                  <span className="btn-primary rounded-full px-4 py-2 text-xs">Yes, place it</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="proof" className="flex flex-col gap-4">
          <h2 id="proof" className="sr-only">Measured, not claimed</h2>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {proof.map((p, i) => (
              <li key={p.label} className="animate-rise rounded-2xl border border-line bg-surface/80 px-5 py-4 shadow-card backdrop-blur" style={{ animationDelay: `${i * 80}ms` }}>
                <span className="block font-display text-3xl font-bold tracking-tight text-accent-ink md:text-4xl">{p.value}</span>
                <span className="mt-1 block text-sm leading-snug text-muted">{p.label}</span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted">
            Measured, not claimed: every dataset intent is run end to end and graded by code.{" "}
            <Link href="/proof" className="inline-block py-2 font-semibold text-accent-ink underline-offset-2 hover:underline">
              Try to break it, and see the report card
            </Link>
          </p>
        </section>

        <section aria-labelledby="why" className="flex flex-col gap-6">
          <h2 id="why" className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            Why people trust Genie with dinner
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f, i) => (
              <li key={f.title} className="card-lift animate-rise rounded-2xl border border-line bg-surface p-5 shadow-card" style={{ animationDelay: `${i * 80}ms` }}>
                <span className={`flex size-11 items-center justify-center rounded-xl ${f.tint}`}>
                  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                    {f.icon}
                  </svg>
                </span>
                <h3 className="mt-4 font-display font-bold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="how" className="rounded-3xl border border-line bg-surface/80 p-6 shadow-card backdrop-blur md:p-10">
          <h2 id="how" className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            How it works
          </h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="flex gap-4">
                <span className="btn-primary flex size-10 shrink-0 items-center justify-center rounded-full font-display text-lg">{s.n}</span>
                <span>
                  <span className="block font-display font-bold">{s.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">{s.detail}</span>
                </span>
              </li>
            ))}
          </ol>
          <Link href="/login" className="btn-primary mt-8 inline-flex min-h-12 items-center rounded-full px-6 text-[15px]">
            Try it now
          </Link>
        </section>
        <ExplainPanel />
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-sm text-muted md:px-8">
        Twiggy Genie · built for India AI Open 2026 · the MCP server is at <code className="font-mono text-ink">/mcp</code>
      </footer>
    </div>
  );
}
