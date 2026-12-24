// Remote MCP endpoint (Streamable HTTP) at /mcp.
// Auth: Authorization: Bearer tg_... (from POST /api/tokens or /api/eval/token).
// Stateless: each POST builds a server bound to the token's user and answers
// with plain JSON, which suits serverless hosting (no long-lived streams).
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/lib/mcp/server";
import { tokenUserId } from "@/lib/tokens";
import { getUser } from "@/lib/users";

function rpcError(status: number, message: string, headers: Record<string, string> = {}) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32001, message }, id: null },
    { status, headers },
  );
}

async function userFromBearer(req: Request) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const id = await tokenUserId(m[1]);
  return id ? getUser(id) : null;
}

export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) {
    return rpcError(401, "Missing or invalid bearer token. Get one from /api/tokens (logged in) or /api/eval/token.", {
      "WWW-Authenticate": 'Bearer realm="twiggy"',
    });
  }

  const server = buildMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // The JSON response is fully built by now; release the per-request server.
    void server.close();
  }
}

// No server-initiated streams or sessions in stateless mode.
const notAllowed = () => rpcError(405, "Method not allowed: use POST.", { Allow: "POST" });
export const GET = notAllowed;
export const DELETE = notAllowed;
