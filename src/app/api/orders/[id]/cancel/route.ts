// POST /api/orders/:id/cancel: allowed until the order is out for delivery.
import { cancelOrder } from "@/lib/commerce/orders";
import { authed } from "@/lib/route";

export const POST = authed(async (_req, user, ctx: RouteContext<"/api/orders/[id]/cancel">) => {
  const { id } = await ctx.params;
  return cancelOrder(user, id);
});
