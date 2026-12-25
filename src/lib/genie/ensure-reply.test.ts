import { describe, expect, it } from "vitest";
import { ensureReply, NO_REPLY_FALLBACK } from "./ensure-reply";

type C = { type: string; delta?: string; id?: string; [k: string]: unknown };
const from = (chunks: C[]) =>
  new ReadableStream<C>({
    start(c) {
      for (const x of chunks) c.enqueue(x);
      c.close();
    },
  });
const collect = async (s: ReadableStream<C>) => {
  const out: C[] = [];
  const r = s.getReader();
  for (;;) {
    const { done, value } = await r.read();
    if (done) return out;
    out.push(value);
  }
};

describe("ensureReply", () => {
  it("adds a fallback before finish when the turn had tool calls but no text (v2 intent 5)", async () => {
    const out = await collect(
      ensureReply(from([{ type: "start" }, { type: "tool-input-available", toolName: "search_restaurants" }, { type: "finish", messageMetadata: { model: "x" } }])),
    );
    expect(out.map((c) => c.type)).toEqual(["start", "tool-input-available", "text-start", "text-delta", "text-end", "finish"]);
    expect(out.find((c) => c.type === "text-delta")?.delta).toBe(NO_REPLY_FALLBACK);
    expect(out.at(-1)?.messageMetadata).toEqual({ model: "x" });
  });

  it("leaves a turn with text alone", async () => {
    const chunks = [{ type: "start" }, { type: "text-delta", id: "1", delta: "Here you go" }, { type: "finish" }];
    expect(await collect(ensureReply(from(chunks)))).toEqual(chunks);
  });

  it("counts whitespace-only text as no reply", async () => {
    const out = await collect(ensureReply(from([{ type: "text-delta", id: "1", delta: "  \n" }, { type: "finish" }])));
    expect(out.some((c) => c.delta === NO_REPLY_FALLBACK)).toBe(true);
  });

  it("adds nothing after an error (the error is the reply)", async () => {
    const chunks = [{ type: "error", errorText: "Genie is busy" }, { type: "finish" }];
    expect(await collect(ensureReply(from(chunks)))).toEqual(chunks);
  });

  it("adds nothing to a stream that ends without a finish (aborted)", async () => {
    const chunks = [{ type: "start" }];
    expect(await collect(ensureReply(from(chunks)))).toEqual(chunks);
  });
});
