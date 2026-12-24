// GET /api/restaurants/:id/menu: every dish, each marked safe_for_you or not.
import { getMenu } from "@/lib/commerce/browse";
import { authed } from "@/lib/route";

export const GET = authed(async (_req, user, ctx: RouteContext<"/api/restaurants/[id]/menu">) => {
  const { id } = await ctx.params;
  return getMenu(user, id);
});
