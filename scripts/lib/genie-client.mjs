// A small client for /api/genie, shared by the scenario check and the evals.
// It posts the whole history like the web page does and reads the streamed
// UI message, returning the tool calls, the text, any stream error and the
// reply's metadata (model, model calls, tokens, server time).
import { readUIMessageStream } from "ai";

export async function evalUser(base, profile) {
  const r = await fetch(new URL("/api/eval/token", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!r.ok) throw new Error(`eval token: ${r.status} ${await r.text()}`);
  return (await r.json()).token;
}

/** A conversation: send() posts the history, reads the streamed reply, keeps it. */
export function chat(base, token) {
  const messages = [];
  let n = 0;
  return {
    messages,
    async send(text) {
      messages.push({ id: `u${++n}`, role: "user", parts: [{ type: "text", text }] });
      const t0 = Date.now();
      const res = await fetch(new URL("/api/genie", base), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages }),
      });
      if (!res.ok) throw new Error(`genie ${res.status}: ${await res.text()}`);
      const errors = [];
      const chunks = res.body
        .pipeThrough(new TextDecoderStream())
        .pipeThrough(sseToChunks())
        .pipeThrough(
          new TransformStream({
            transform(chunk, controller) {
              if (chunk.type === "error") errors.push(chunk.errorText);
              else controller.enqueue(chunk);
            },
          }),
        );
      let reply = { id: `a${n}`, role: "assistant", parts: [] };
      for await (const m of readUIMessageStream({ stream: chunks })) reply = m;
      messages.push(reply);
      const tools = reply.parts
        .filter((p) => p.type === "dynamic-tool")
        .map((p) => {
          const text = p.output?.content?.find((c) => c.type === "text")?.text;
          let data = {};
          try {
            data = text ? JSON.parse(text) : {};
          } catch {
            /* not JSON */
          }
          return { name: p.toolName, input: p.input, ok: !p.output?.isError && data.ok !== false, data };
        });
      const said = reply.parts.filter((p) => p.type === "text").map((p) => p.text).join("").trim();
      return { tools, said, names: tools.map((t) => t.name), error: errors[0] ?? null, meta: reply.metadata ?? {}, ms: Date.now() - t0 };
    },
  };
}

function sseToChunks() {
  let buf = "";
  return new TransformStream({
    transform(text, controller) {
      buf += text;
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const event = buf.slice(0, i);
        buf = buf.slice(i + 2);
        for (const line of event.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6);
          if (data !== "[DONE]") controller.enqueue(JSON.parse(data));
        }
      }
    },
  });
}
