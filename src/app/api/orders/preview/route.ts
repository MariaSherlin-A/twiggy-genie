// POST /api/orders/preview: freeze the cart into a summary and return a
// confirmation_id. Show it to the user; only then call POST /api/orders.
import { previewOrder } from "@/lib/commerce/orders";
import { authed } from "@/lib/route";

export const POST = authed(async (_req, user) => Response.json(await previewOrder(user), { status: 201 }));
