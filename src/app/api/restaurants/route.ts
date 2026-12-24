// GET /api/restaurants?q=&cuisine=&max_price=&max_eta=&min_spice=&include_closed=&limit=
// Restaurants in the caller's city with dishes that are safe for their diet
// and allergens.
import { z } from "zod";
import { searchRestaurants } from "@/lib/commerce/browse";
import { jsonError } from "@/lib/http";
import { authed } from "@/lib/route";

const num = z.coerce.number().finite().optional();
const query = z.object({
  q: z.string().max(100).optional(),
  cuisine: z.string().max(50).optional(),
  max_price: num.pipe(z.number().positive().optional()),
  max_eta: num.pipe(z.number().positive().optional()),
  min_spice: num.pipe(z.number().min(0).max(5).optional()),
  include_closed: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  limit: num.pipe(z.number().int().min(1).max(30).optional()),
});

export const GET = authed(async (req, user) => {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return jsonError(400, "invalid query", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  const p = parsed.data;
  return searchRestaurants(user, {
    query: p.q,
    cuisine: p.cuisine,
    max_price: p.max_price,
    max_eta_minutes: p.max_eta,
    min_spice: p.min_spice,
    include_closed: p.include_closed,
    limit: p.limit,
  });
});
