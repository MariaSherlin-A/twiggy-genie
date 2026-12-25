// POST /api/demo/login { persona } → a fresh copy of that demo person, logged in.
// Every click makes a new test user (is_eval, cleaned up after 48 h), so judges
// trying the same persona never see each other's cart or orders.
import { z } from "zod";
import { jsonError, readBody } from "@/lib/http";
import { PERSONAS } from "@/lib/personas";
import { clientIp, limited } from "@/lib/ratelimit";
import { createSession } from "@/lib/session";
import { createUser } from "@/lib/users";

const input = z.object({ persona: z.enum(PERSONAS.map((p) => p.id) as [string, ...string[]]) });

export async function POST(req: Request) {
  const body = await readBody(req, input);
  if (body instanceof Response) return body;
  const busy = await limited([[`demo:ip:${clientIp(req)}`, 30, 3600]]);
  if (busy) return jsonError(429, "Too many demo logins from here. Please wait a few minutes.");

  const p = PERSONAS.find((x) => x.id === body.persona)!;
  const user = await createUser({
    email: null,
    passwordHash: null,
    name: p.name,
    city: p.city,
    diet: p.diet,
    allergens: [...p.allergens],
    budget: p.budget ?? undefined,
    isEval: true,
  });
  if (!user) throw new Error("demo user insert returned no row");
  await createSession(user.id);
  return Response.json({ user }, { status: 201 });
}
