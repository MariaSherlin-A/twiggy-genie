"use client";
// "Ask how it's built": a chat-style box with prepared answers. No AI runs
// here; a typed question is matched to an answer by keywords (answers.ts).
import { useEffect, useRef, useState } from "react";
import { ANSWERS, codeUrl, commitUrl, findAnswer, type Answer } from "@/lib/explain/answers";

type Turn = { q: string; a: Answer | null };

export function ExplainPanel() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!turns.length) return;
    const box = log.current;
    if (box) box.scrollTo({ top: end.current?.offsetTop ?? box.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const ask = (q: string, a: Answer | null) => setTurns((t) => [...t, { q, a }]);
  const asked = new Set(turns.map((t) => t.a?.id));

  return (
    <section aria-labelledby="explain" className="rounded-3xl border border-line bg-surface/80 p-6 shadow-card backdrop-blur md:p-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="explain" className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            Ask how it&apos;s built
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            The questions a reviewer asks, answered by the builder, with links to the code that proves each answer.
          </p>
        </div>
        <span className="rounded-full bg-chip px-3 py-1 text-xs font-semibold text-accent-ink">Prepared answers · no AI</span>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-raised">
        <div ref={log} className="max-h-[480px] space-y-4 overflow-y-auto p-4 md:p-5" aria-live="polite">
          {turns.length === 0 && <p className="text-sm text-muted">Tap a question below, or type your own.</p>}
          {turns.map((t, i) => (
            <div key={i} className="space-y-3">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-plum px-4 py-2.5 text-sm text-white">{t.q}</p>
              {t.a ? <AnswerCard a={t.a} /> : <NoMatch />}
            </div>
          ))}
          <div ref={end} />
        </div>

        <div className="border-t border-line p-3 md:p-4">
          <div className="flex flex-wrap gap-2">
            {ANSWERS.filter((a) => !asked.has(a.id)).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => ask(a.question, a)}
                className="min-h-11 rounded-full border border-line-strong bg-surface px-3.5 py-2 text-left text-[13px] font-semibold text-ink hover:border-accent hover:text-accent-ink"
              >
                {a.chip}
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const q = text.trim().slice(0, 300);
              if (!q) return;
              ask(q, findAnswer(q));
              setText("");
            }}
          >
            <label htmlFor="explain-q" className="sr-only">
              Your question about how it&apos;s built
            </label>
            <input
              id="explain-q"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. how do you stop prompt injection?"
              className="min-h-11 flex-1 rounded-full border border-line-strong bg-surface px-4 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
            <button type="submit" className="btn-primary min-h-11 rounded-full px-5 text-sm">
              Ask
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

function AnswerCard({ a }: { a: Answer }) {
  return (
    <div className="max-w-[95%] rounded-2xl rounded-bl-md border border-line bg-surface p-4 text-sm leading-relaxed shadow-card">
      {a.body.map((p, i) => (
        <p key={i} className={i ? "mt-2.5" : ""}>
          {p}
        </p>
      ))}
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">In the code</p>
      <ul className="mt-1.5 space-y-1">
        {a.code.map((c) => (
          <li key={c.path}>
            <a href={codeUrl(c.path)} target="_blank" rel="noreferrer" className="inline-block py-1 font-mono text-[12.5px] font-semibold text-accent-ink underline-offset-2 hover:underline">
              {c.path}
            </a>
            <span className="text-muted"> · {c.what}</span>
          </li>
        ))}
        {a.commits?.map((c) => (
          <li key={c.sha}>
            <a href={commitUrl(c.sha)} target="_blank" rel="noreferrer" className="inline-block py-1 font-mono text-[12.5px] font-semibold text-accent-ink underline-offset-2 hover:underline">
              {c.sha}
            </a>
            <span className="text-muted"> · {c.what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoMatch() {
  return (
    <div className="max-w-[95%] rounded-2xl rounded-bl-md border border-line bg-surface p-4 text-sm leading-relaxed text-muted shadow-card">
      No prepared answer matches that yet. These answers are written ahead of time, not generated, so try one of the questions below.
    </div>
  );
}
