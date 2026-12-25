// A turn must never end in an empty bubble. In the v2 eval (intent 5, Pune has
// no biryani) Genie ran five searches, found nothing and ended the turn without
// a word. This passes the UI message stream through unchanged, and if it is
// about to finish with no text and no error, writes a short fallback reply
// just before the finish chunk (which carries the metadata).

export const NO_REPLY_FALLBACK =
  "I looked but couldn't find anything that fits your request and your profile. Could you try a different dish, or should I suggest something that is available near you?";

type Chunk = { type: string; delta?: string; [k: string]: unknown };

export function ensureReply<C extends Chunk>(stream: ReadableStream<C>, fallback = NO_REPLY_FALLBACK): ReadableStream<C> {
  let said = false;
  const fallbackChunks = (): C[] => {
    const id = "genie-fallback";
    return [
      { type: "text-start", id },
      { type: "text-delta", id, delta: fallback },
      { type: "text-end", id },
    ] as unknown as C[];
  };
  return stream.pipeThrough(
    new TransformStream<C, C>({
      transform(chunk, ctl) {
        if ((chunk.type === "text-delta" && chunk.delta?.trim()) || chunk.type === "error") said = true;
        if (chunk.type === "finish" && !said) {
          for (const c of fallbackChunks()) ctl.enqueue(c);
          said = true;
        }
        ctl.enqueue(chunk);
      },
      flush(ctl) {
        // A stream that ends without a finish chunk (aborted) gets nothing added.
        void ctl;
      },
    }),
  );
}
