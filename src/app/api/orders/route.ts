// GET  /api/orders                                  recent orders with status
// POST /api/orders { confirmation_id, confirm_total? }  place the previewed order
import { z } from "zod";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { readBody } from "@/lib/http";
import { authed } from "@/lib/route";

const placeInput = z.object({
  confirmation_id: z.string().min(1).max(40),
  confirm_total: z.number().int().optional(),
  confirm_high_value: z.boolean().optional(),
});

export const GET = authed(async (_req, user) => listOrders(user));

export const POST = authed(async (req, user) => {
  const body = await readBody(req, placeInput);
  if (body instanceof Response) return body;
  return Response.json(await placeOrder(user, body), { status: 201 });
});
