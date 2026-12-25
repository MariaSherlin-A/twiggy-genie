// POST /api/auth/login: { email, password } -> session cookie.
import { jsonError, readBody } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import { loginInput } from "@/lib/profile";
import { createSession } from "@/lib/session";
import { getLogin, getUser } from "@/lib/users";
import { clientIp, limited } from "@/lib/ratelimit";

// Checked against when the email is unknown, so both cases take the same time
// and the response can't be used to find out which emails have accounts.
let dummyHash: Promise<string> | undefined;

export async function POST(req: Request) {
  const body = await readBody(req, loginInput);
  if (body instanceof Response) return body;
  if (await limited([[`login:ip:${clientIp(req)}`, 30, 900]])) return jsonError(429, "Too many login attempts; please wait a few minutes.");

  const login = await getLogin(body.email);
  dummyHash ??= hashPassword("not-a-real-password");
  const ok = await verifyPassword(body.password, login?.password_hash ?? (await dummyHash));
  if (!login || !ok) return jsonError(401, "wrong email or password");

  await createSession(login.id);
  return Response.json({ user: await getUser(login.id) });
}
