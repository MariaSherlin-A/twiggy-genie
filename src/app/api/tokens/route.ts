// GET  /api/tokens: the logged-in user's MCP tokens (ids and labels, never the tokens).
// POST /api/tokens: create an MCP bearer token for an outside assistant
// (Claude Desktop, Cursor). Body: { label? }. The token is returned once and
// cannot be shown again. Both need the login session, not a bearer token.
import { z } from "zod";
import { jsonError, readBody } from "@/lib/http";
import { sessionUserId } from "@/lib/session";
import { issueToken, listTokens } from "@/lib/tokens";

const input = z.object({ label: z.string().trim().max(60).optional() });

export async function POST(req: Request) {
  // Session only: a bearer token must not be able to mint more tokens.
  const userId = await sessionUserId();
  if (!userId) return jsonError(401, "log in first");
  const body = await readBody(req, input);
  if (body instanceof Response) return body;
  const token = await issueToken(userId, body.label ?? null);
  return Response.json({ token }, { status: 201 });
}

export async function GET() {
  const userId = await sessionUserId();
  if (!userId) return jsonError(401, "log in first");
  return Response.json({ tokens: await listTokens(userId) });
}
