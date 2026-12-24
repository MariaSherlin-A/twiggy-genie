// POST /api/genie: Genie chat (AI SDK UI message stream).
// Genie uses the very same MCP server outside assistants use, connected
// in-process (no HTTP hop, no token needed for web users), so its tools and
// guardrails are identical to /mcp.
import { createMCPClient } from "@ai-sdk/mcp";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { convertToModelMessages, stepCountIs, streamText, type ToolSet, type UIMessage } from "ai";
import { currentUser } from "@/lib/auth";
import { genieConfigured, genieModel } from "@/lib/genie/model";
import { geniePrompt } from "@/lib/genie/prompt";
import { jsonError } from "@/lib/http";
import { buildMcpServer } from "@/lib/mcp/server";

export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_BODY_BYTES = 200_000;
const MAX_STEPS = 10;

const refusal = (error: string, code: string) => ({
  isError: true,
  content: [{ type: "text", text: JSON.stringify({ error, code }) }],
});

/**
 * Code-level confirmation for the web chat: a preview and the order can't
 * happen in the same turn. After preview_order the user must reply first,
 * whatever the model (or text injected into restaurant data) decides.
 */
function guardTools(tools: ToolSet): ToolSet {
  let previewedThisTurn = false;
  return Object.fromEntries(
    Object.entries(tools).map(([name, t]) => [
      name,
      {
        ...t,
        execute: async (input: unknown, options: Parameters<NonNullable<typeof t.execute>>[1]) => {
          if (name === "place_order" && previewedThisTurn) {
            return refusal(
              "Show the preview to the user and wait for their reply before placing the order.",
              "await_user_confirmation",
            );
          }
          const out = await t.execute!(input, options);
          if (name === "preview_order" && !(out as { isError?: boolean })?.isError) previewedThisTurn = true;
          return out;
        },
      },
    ]),
  ) as ToolSet;
}

export async function POST(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "log in first");
  if (!genieConfigured()) return jsonError(503, "Genie is not configured: no AI model API key is set.");

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return jsonError(413, "conversation too long; start a new chat");
  let messages: UIMessage[];
  try {
    messages = (JSON.parse(raw) as { messages: UIMessage[] }).messages;
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
  } catch {
    return jsonError(400, "body must be { messages: UIMessage[] }");
  }
  messages = messages.slice(-MAX_MESSAGES);

  // In-process MCP: server and client linked by an in-memory transport.
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer(user);
  await server.connect(serverSide);
  const mcp = await createMCPClient({ transport: clientSide as never });
  const close = async () => {
    await mcp.close().catch(() => {});
    await server.close().catch(() => {});
  };

  try {
    const tools = guardTools(await mcp.tools());
    let usedFallback = false;
    const { model, info } = genieModel((e) => {
      usedFallback = true;
      console.warn("genie: primary model failed, using fallback", e instanceof Error ? e.message : e);
    });

    const result = streamText({
      model,
      system: geniePrompt(user),
      messages: await convertToModelMessages(messages, { ignoreIncompleteToolCalls: true }),
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      abortSignal: req.signal,
      onFinish: close,
      onAbort: close,
      onError: async ({ error }) => {
        console.error("genie stream error", error);
        await close();
      },
    });

    return result.toUIMessageStreamResponse({
      messageMetadata: ({ part }) =>
        part.type === "finish" ? { model: usedFallback ? info.fallback : (info.primary ?? info.fallback) } : undefined,
      onError: () => "Genie ran into a problem talking to the AI model. Please try again.",
    });
  } catch (e) {
    await close();
    throw e;
  }
}
