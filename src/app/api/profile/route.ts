// GET /api/profile: the caller's profile (session cookie or bearer token).
// PATCH /api/profile: change name, city, diet, allergens or delivery location.
import { currentUser } from "@/lib/auth";
import { jsonError, readBody } from "@/lib/http";
import { profileUpdateInput } from "@/lib/profile";
import { updateProfile } from "@/lib/users";
import { usualOrder } from "@/lib/commerce/orders";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "not logged in");
  return Response.json({ user, usual: await usualOrder(user) });
}

export async function PATCH(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "not logged in");
  const patch = await readBody(req, profileUpdateInput);
  if (patch instanceof Response) return patch;
  return Response.json({ user: await updateProfile(user, patch) });
}
