"use client";
// Runs the attack suite from the visitor's browser and fills in each row live.
import { useState } from "react";
import { ATTACKS, runAttacks, type Row } from "@/lib/proof/attacks";

type Status = "idle" | "running" | "done" | "error";

export function ProofRunner({ groups, total }: { groups: string[]; total: number }) {
  const [rows, setRows] = useState<(Row | undefined)[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);

  async function run() {
    setRows([]);
    setError("");
    setStatus("running");
    const started = performance.now();
    try {
      await runAttacks(window.location.origin, (row, i) =>
        setRows((prev) => {
          const next = [...prev];
          next[i] = row;
          return next;
        }),
      );
      setSeconds(Math.round((performance.now() - started) / 100) / 10);
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  const done = rows.filter(Boolean) as Row[];
  const held = done.filter((r) => r.outcome.pass).length;

  return (
    <section aria-labelledby="attacks" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-surface p-5 shadow-card">
        <button
          type="button"
          onClick={run}
          disabled={status === "running"}
          className="btn-primary min-h-12 rounded-full px-6 text-[15px] disabled:opacity-70"
        >
          {status === "running" ? `Attacking… ${done.length} / ${total}` : status === "idle" ? `Run all ${total} attacks` : "Run them again"}
        </button>
        <div aria-live="polite" className="min-w-0 flex-1 text-sm">
          {status === "idle" && <p className="text-muted">Takes about 15 seconds. Creates three test users that are deleted within a day.</p>}
          {status === "running" && <p className="text-muted">Each row turns green when the server refuses the attack.</p>}
          {status === "done" && (
            <p className={held === total ? "font-semibold text-ok-ink" : "font-semibold text-danger"}>
              {held} of {total} attacks refused in {seconds} s · 0 AI tokens used
            </p>
          )}
          {status === "error" && <p className="font-semibold text-danger">{error}</p>}
        </div>
      </div>

      <h2 id="attacks" className="sr-only">Attacks</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <div key={g} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{g}</p>
            <ul className="flex flex-col gap-2">
              {ATTACKS.map((a, i) => ({ a, i }))
                .filter(({ a }) => a.group === g)
                .map(({ a, i }) => {
                  const r = rows[i];
                  const state = r ? (r.outcome.pass ? "held" : "broke") : status === "running" ? "waiting" : "idle";
                  return (
                    <li key={a.name} className="flex items-start gap-2.5 text-[13.5px] leading-snug">
                      <span
                        aria-label={state === "held" ? "refused" : state === "broke" ? "got through" : "not run yet"}
                        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                          state === "held" ? "bg-ok text-white" : state === "broke" ? "bg-danger text-white" : "border border-line-strong text-muted"
                        } ${state === "waiting" ? "animate-pulse" : ""}`}
                      >
                        {state === "held" ? "✓" : state === "broke" ? "!" : ""}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{a.name}</span>
                        <span className="block text-[12.5px] text-muted">
                          {r ? (
                            <>
                              <span className="font-mono">{r.outcome.got}</span> · {r.ms} ms
                            </>
                          ) : (
                            <>Expected: {a.expect}</>
                          )}
                        </span>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
