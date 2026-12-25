// POST /api/auth/signup: create an account and log in.
// Body: { email, password, city, name?, diet?, allergens?, address?, lat?, lng? }
import { jsonError, readBody } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { signupInput } from "@/lib/profile";
import { createSession } from "@/lib/session";
import { createUser } from "@/lib/users";
import { clientIp, limited } from "@/lib/ratelimit";

export async function POST(req: Request) {
  const body = await readBody(req, signupInput);
  if (body instanceof Response) return body;
  if (await limited([[`signup:ip:${clientIp(req)}`, 20, 3600]])) return jsonError(429, "Too many sign-ups from here; please wait a while.");

  const { password, ...profile } = body;
  const user = await createUser({ ...profile, passwordHash: await hashPassword(password) });
  if (!user) return jsonError(409, "an account with this email already exists");

  await createSession(user.id);
  return Response.json({ user }, { status: 201 });
}
