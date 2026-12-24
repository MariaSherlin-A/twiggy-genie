// Who is calling? A bearer token (MCP clients, eval scripts) or the web
// session cookie. The bearer token wins when both are present.
import "server-only";
import { sessionUserId } from "@/lib/session";
import { tokenUserId } from "@/lib/tokens";
import { getUser, type User } from "@/lib/users";

export async function currentUser(req: Request): Promise<User | null> {
  const header = req.headers.get("authorization");
  if (header) {
    const m = /^Bearer\s+(\S+)$/i.exec(header);
    if (!m) return null; // malformed header: don't fall back to the cookie
    const id = await tokenUserId(m[1]);
    return id ? getUser(id) : null;
  }
  const id = await sessionUserId();
  return id ? getUser(id) : null;
}
