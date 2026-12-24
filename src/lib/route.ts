// Wraps a route handler: requires a logged-in user (cookie or bearer token)
// and turns a CommerceError into a JSON refusal with the right status.
import "server-only";
import { currentUser } from "@/lib/auth";
import { CommerceError } from "@/lib/commerce/errors";
import { jsonError } from "@/lib/http";
import type { User } from "@/lib/users";

export function authed<Ctx>(fn: (req: Request, user: User, ctx: Ctx) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    const user = await currentUser(req);
    if (!user) return jsonError(401, "not logged in: send a session cookie or Authorization: Bearer <token>");
    try {
      const out = await fn(req, user, ctx);
      return out instanceof Response ? out : Response.json(out);
    } catch (e) {
      if (e instanceof CommerceError) return Response.json(e.toJSON(), { status: e.status });
      throw e;
    }
  };
}
