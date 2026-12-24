// DELETE /api/tokens/:id: revoke one of your own MCP tokens (id from GET /api/tokens).
import { jsonError } from "@/lib/http";
import { sessionUserId } from "@/lib/session";
import { revokeToken } from "@/lib/tokens";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/tokens/[id]">) {
  const userId = await sessionUserId();
  if (!userId) return jsonError(401, "log in first");
  const { id } = await ctx.params;
  if (!(await revokeToken(userId, id))) return jsonError(404, "no active token with that id on your account");
  return new Response(null, { status: 204 });
}
