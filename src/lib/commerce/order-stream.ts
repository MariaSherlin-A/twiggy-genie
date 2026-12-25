// Live order status as Server-Sent Events (plan G16). Status is computed from
// the clock (status.ts), so the stream just re-reads the order every few
// seconds and sends an event only when something the user sees changed.
// Serverless functions stop at maxDuration, so the stream ends before that;
// the browser's EventSource reconnects by itself (the "retry" line), and the
// stream sends "end" once the order is delivered or cancelled.

export type Tracked = { order_id: string; status: string; minutes_remaining: number } & Record<string, unknown>;

const FINAL = new Set(["delivered", "cancelled"]);

export async function* orderEvents(
  load: () => Promise<Tracked>,
  opts: { intervalMs?: number; maxMs?: number; pingEveryMs?: number; signal?: AbortSignal; sleep?: (ms: number) => Promise<void>; now?: () => number } = {},
): AsyncGenerator<string> {
  const interval = opts.intervalMs ?? 5_000;
  const maxMs = opts.maxMs ?? 50_000;
  const pingEvery = opts.pingEveryMs ?? 15_000;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const start = now();
  let lastKey = "";
  let lastSent = start;

  yield "retry: 3000\n\n";
  while (!opts.signal?.aborted) {
    const o = await load();
    const key = `${o.status}|${o.minutes_remaining}`;
    if (key !== lastKey) {
      lastKey = key;
      lastSent = now();
      yield `event: status\ndata: ${JSON.stringify(o)}\n\n`;
    }
    if (FINAL.has(o.status)) {
      yield "event: end\ndata: {}\n\n";
      return;
    }
    if (now() - start + interval > maxMs) return; // the client reconnects
    if (now() - lastSent >= pingEvery) {
      lastSent = now();
      yield ": ping\n\n";
    }
    await sleep(interval);
  }
}
