// GET    /api/cart                                   view the cart
// POST   /api/cart  { dish_id, quantity?, replace_cart? }  add (guardrails apply)
// PATCH  /api/cart  { dish_id, quantity }             set quantity; 0 removes
// DELETE /api/cart                                   empty the cart
import { z } from "zod";
import { addToCart, clearCart, setCartQuantity, viewCart } from "@/lib/commerce/cart";
import { readBody } from "@/lib/http";
import { authed } from "@/lib/route";

const addInput = z.object({
  dish_id: z.string().min(1).max(10),
  quantity: z.number().int().optional(),
  replace_cart: z.boolean().optional(),
});
const setInput = z.object({ dish_id: z.string().min(1).max(10), quantity: z.number().int() });

export const GET = authed(async (_req, user) => viewCart(user));

export const POST = authed(async (req, user) => {
  const body = await readBody(req, addInput);
  if (body instanceof Response) return body;
  return addToCart(user, body);
});

export const PATCH = authed(async (req, user) => {
  const body = await readBody(req, setInput);
  if (body instanceof Response) return body;
  return setCartQuantity(user, body.dish_id, body.quantity);
});

export const DELETE = authed(async (_req, user) => clearCart(user));
