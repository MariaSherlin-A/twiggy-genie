// POST /api/eval/token: for automated tests. Body is an intents-style profile,
// { diet, allergens, city, budget? } (budget is saved on the profile). Creates a fresh user with no login,
// delivering to the city centre, and returns { token } for use as the MCP
// bearer token. Each call makes a new user, so test runs never share a cart.
import { readBody } from "@/lib/http";
import { evalProfileInput } from "@/lib/profile";
import { issueToken } from "@/lib/tokens";
import { createUser } from "@/lib/users";

export async function POST(req: Request) {
  const body = await readBody(req, evalProfileInput);
  if (body instanceof Response) return body;

  const user = await createUser({
    email: null,
    passwordHash: null,
    name: body.name ?? "Eval user",
    city: body.city,
    diet: body.diet,
    allergens: body.allergens,
    budget: body.budget,
    isEval: true, // rule 2.4: marked for cleanup
  });
  if (!user) throw new Error("eval user insert returned no row");

  const token = await issueToken(user.id, "eval");
  return Response.json({ token, user }, { status: 201 });
}
