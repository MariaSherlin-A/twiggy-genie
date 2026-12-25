import { describe, expect, it } from "vitest";
import { orderEvents, type Tracked } from "./order-stream";

/** A fake clock: sleep() moves time forward instantly. */
function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

async function collect(gen: AsyncGenerator<string>) {
  const out: string[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

const order = (status: string, minutes_remaining: number): Tracked => ({ order_id: "ORD-1", status, minutes_remaining });

describe("orderEvents", () => {
  it("sends a status event only when the status or minutes change, and ends on delivery", async () => {
    const seq = [order("placed", 30), order("placed", 30), order("preparing", 28), order("preparing", 28), order("delivered", 0)];
    let i = 0;
    const c = clock();
    const events = await collect(orderEvents(async () => seq[Math.min(i++, seq.length - 1)], { ...c, intervalMs: 5000, maxMs: 60_000 }));
    expect(events[0]).toBe("retry: 3000\n\n");
    const statuses = events.filter((e) => e.startsWith("event: status")).map((e) => JSON.parse(e.split("data: ")[1]).status);
    expect(statuses).toEqual(["placed", "preparing", "delivered"]);
    expect(events.at(-1)).toBe("event: end\ndata: {}\n\n");
  });

  it("stops before the time limit so the browser reconnects", async () => {
    const c = clock();
    const events = await collect(orderEvents(async () => order("out_for_delivery", 12), { ...c, intervalMs: 5000, maxMs: 20_000, pingEveryMs: 100_000 }));
    expect(events.filter((e) => e.startsWith("event: status"))).toHaveLength(1);
    expect(events.some((e) => e.startsWith("event: end"))).toBe(false);
    expect(c.now()).toBeLessThanOrEqual(20_000);
  });

  it("sends keep-alive pings while nothing changes", async () => {
    const c = clock();
    const events = await collect(orderEvents(async () => order("preparing", 20), { ...c, intervalMs: 5000, maxMs: 50_000, pingEveryMs: 15_000 }));
    expect(events.filter((e) => e === ": ping\n\n").length).toBeGreaterThanOrEqual(2);
  });

  it("ends at once for a cancelled order", async () => {
    const c = clock();
    const events = await collect(orderEvents(async () => order("cancelled", 0), c));
    expect(events.map((e) => e.split("\n")[0])).toEqual(["retry: 3000", "event: status", "event: end"]);
  });
});
