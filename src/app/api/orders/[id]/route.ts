// GET /api/orders/:id: live status (id "latest" = most recent order).
import { trackOrder } from "@/lib/commerce/orders";
import { authed } from "@/lib/route";

export const GET = authed(async (_req, user, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params;
  return trackOrder(user, id === "latest" ? undefined : id);
});
