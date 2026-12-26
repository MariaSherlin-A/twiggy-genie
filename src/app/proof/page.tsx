// /proof: "Try to break it". Anyone can run the attack suite live from their
// own browser and watch each guardrail hold, then see the eval report card.
import type { Metadata } from "next";
import Link from "next/link";
import { Backdrop, Wordmark } from "@/components/brand";
import { ATTACKS } from "@/lib/proof/attacks";
import { REPORT } from "@/lib/proof/report";
import { ProofRunner } from "./runner";

export const metadata: Metadata = {
  title: "Try to break it",
  description: `Run ${ATTACKS.length} real attacks on Twiggy Genie's live API and MCP server from your browser, and see its eval report card.`,
};

export default function ProofPage() {
  return (
    <div className="relative flex flex-1 flex-col">
      <Backdrop />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 md:px-8">
        <Wordmark />
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/connect" className="hidden min-h-11 items-center rounded-full px-4 font-semibold text-muted hover:text-ink sm:flex">
            For AI assistants
          </Link>
          <Link href="/login" className="btn-ghost flex min-h-11 items-center rounded-full px-5 font-semibold">
            Try Genie
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-14 px-5 pb-20 pt-6 md:px-8 md:pt-10">
        <section className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1.5 text-xs font-semibold text-accent-ink shadow-card backdrop-blur">
            <span className="size-2 animate-pulse rounded-full bg-ok" aria-hidden /> Live, from your browser, no AI involved
          </p>
          <h1 className="mt-5 font-display text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            Try to break it. <span className="brand-gradient-text">Watch every guardrail hold.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-muted">
            One click runs {ATTACKS.length} real attacks on this site&apos;s ordering API and its MCP server, the one AI assistants use: allergens, wrong
            diets, fake prices, orders without a yes, other people&apos;s orders, injected instructions and hostile input. They run as three throwaway
            test users. No AI model is called, so every result comes from the server&apos;s own code, and it takes under a minute.
          </p>
        </section>

        <ProofRunner groups={[...new Set(ATTACKS.map((a) => a.group))]} total={ATTACKS.length} />

        <section aria-labelledby="report" className="flex flex-col gap-5">
          <div>
            <h2 id="report" className="font-display text-2xl font-bold tracking-tight md:text-3xl">The report card</h2>
            <p className="mt-2 max-w-2xl text-muted">
              The attacks above test the code. The eval tests Genie: all 40 requests from the dataset, each run as a real conversation with a fresh user,
              graded by code against the raw data, never by an AI.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {REPORT.headline.map((h) => (
              <div key={h.label} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
                <p className="font-display text-3xl font-bold tracking-tight">{h.value}</p>
                <p className="mt-1 text-sm font-semibold">{h.label}</p>
                <p className="mt-1 text-[13px] leading-snug text-muted">{h.note}</p>
              </div>
            ))}
          </div>
          <p className="text-[13px] text-muted">
            {REPORT.model}{" "}
            <a href={REPORT.link} className="inline-block py-2 font-semibold text-accent-ink underline-offset-2 hover:underline">
              Every intent, transcript and check
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
