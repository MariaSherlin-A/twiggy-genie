// add_to_cart / view_cart. Every add is checked against the guardrails:
// dish exists, restaurant open and in the user's city, diet, allergens,
// one restaurant per cart, quantity limit.
import "server-only";
import { sql } from "@/lib/db";
import type { User } from "@/lib/users";
import { catalogue, normaliseId, type Dish, type Restaurant } from "./catalogue";
import { CommerceError } from "./errors";
import { HIGH_VALUE_TOTAL, MAX_QTY_PER_DISH, dishProblems, etaMinutes, haversineKm } from "./rules";

export type CartLine = { dish: Dish; quantity: number };

/** Throws the first guardrail this dish breaks for this user. */
export function assertOrderable(user: User, r: Restaurant, d: Dish) {
  if (!r.is_open) {
    throw new CommerceError("restaurant_closed", `${r.name} is closed and is not taking orders.`, { restaurant_id: r.id });
  }
  if (r.city !== user.city) {
    throw new CommerceError("wrong_city", `${r.name} is in ${r.city}, but you deliver to ${user.city}.`, { restaurant_id: r.id });
  }
  const problems = dishProblems(user, d);
  if (problems.length) {
    const allergen = problems.some((p) => p.startsWith("contains"));
    throw new CommerceError(
      allergen ? "allergen_conflict" : "diet_conflict",
      `Can't add ${d.name} (${d.id}): ${problems.join("; ")}.`,
      { dish_id: d.id, problems },
    );
  }
}

async function cartLines(userId: string): Promise<CartLine[]> {
  const { dishes } = await catalogue();
  const rows = await sql`SELECT dish_id, quantity FROM cart_items WHERE user_id = ${userId} ORDER BY added_at, dish_id`;
  return rows.flatMap((row) => {
    const dish = dishes.get(row.dish_id as string);
    return dish ? [{ dish, quantity: row.quantity as number }] : [];
  });
}

/** Cart contents with totals; also used by preview_order. */
export async function cartSummary(user: User) {
  const { restaurants } = await catalogue();
  const lines = await cartLines(user.id);
  if (!lines.length) {
    return { restaurant: null, items: [], item_count: 0, total: 0, eta_minutes: null, prep_minutes: 0, lines, issues: [] };
  }
  const r = restaurants.get(lines[0].dish.restaurant_id)!;
  const km = haversineKm(user, r);
  const prep = Math.max(...lines.map((l) => l.dish.prep_minutes));
  const total = lines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0);

  // Re-check now: the profile may have changed since the items were added.
  const issues: string[] = [];
  for (const l of lines) {
    try {
      assertOrderable(user, r, l.dish);
    } catch (e) {
      if (e instanceof CommerceError) issues.push(e.message);
      else throw e;
    }
  }

  return {
    restaurant: { id: r.id, name: r.name, is_open: r.is_open },
    items: lines.map((l) => ({
      dish_id: l.dish.id,
      name: l.dish.name,
      price: l.dish.price,
      quantity: l.quantity,
      line_total: l.dish.price * l.quantity,
    })),
    item_count: lines.reduce((n, l) => n + l.quantity, 0),
    total,
    eta_minutes: etaMinutes(prep, km),
    prep_minutes: prep,
    lines,
    issues,
  };
}

/** Warnings (not blocks) for the user's own budget and the ₹2,000 rule. */
export function budgetWarnings(user: User, total: number) {
  const warnings: string[] = [];
  const overBudget = user.budget !== null && total > user.budget;
  if (overBudget) warnings.push(`Total ₹${total} is over the user's budget of ₹${user.budget}. Tell them before going ahead.`);
  if (total > HIGH_VALUE_TOTAL) warnings.push(`Total is over ₹${HIGH_VALUE_TOTAL}; the user must confirm the amount again before ordering.`);
  return { over_budget: overBudget, budget: user.budget, ...(warnings.length ? { warnings } : {}) };
}

export async function viewCart(user: User) {
  const s = await cartSummary(user);
  const summary = { restaurant: s.restaurant, items: s.items, item_count: s.item_count, total: s.total, eta_minutes: s.eta_minutes, issues: s.issues };
  return {
    ...summary,
    deliver_to: user.address,
    ...budgetWarnings(user, summary.total),
  };
}

export async function addToCart(user: User, input: { dish_id: string; quantity?: number; replace_cart?: boolean }) {
  const { dishes, restaurants } = await catalogue();
  const id = normaliseId(input.dish_id, "D");
  const dish = dishes.get(id);
  if (!dish) throw new CommerceError("not_found", `No dish with id ${input.dish_id}.`);
  const r = restaurants.get(dish.restaurant_id)!;
  assertOrderable(user, r, dish);

  const qty = input.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_DISH) {
    throw new CommerceError("quantity_limit", `Quantity must be a whole number from 1 to ${MAX_QTY_PER_DISH}.`);
  }

  const lines = await cartLines(user.id);
  const otherRestaurant = lines.find((l) => l.dish.restaurant_id !== dish.restaurant_id);
  if (otherRestaurant && !input.replace_cart) {
    const other = restaurants.get(otherRestaurant.dish.restaurant_id)!;
    throw new CommerceError(
      "cart_other_restaurant",
      `Your cart has items from ${other.name}. One order can only come from one restaurant: ` +
        `ask the user, then retry with replace_cart: true to empty the cart first.`,
      { cart_restaurant_id: other.id },
    );
  }

  const existing = lines.find((l) => l.dish.id === dish.id && !input.replace_cart)?.quantity ?? 0;
  if (existing + qty > MAX_QTY_PER_DISH) {
    throw new CommerceError("quantity_limit", `At most ${MAX_QTY_PER_DISH} of one dish (already ${existing} in cart).`);
  }

  await sql.transaction([
    ...(input.replace_cart ? [sql`DELETE FROM cart_items WHERE user_id = ${user.id}`] : []),
    sql`INSERT INTO cart_items (user_id, dish_id, quantity) VALUES (${user.id}, ${dish.id}, ${qty})
        ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,
  ]);
  return { added: { dish_id: dish.id, name: dish.name, quantity: qty }, cart: await viewCart(user) };
}

/** Set a line's quantity; 0 removes it. */
export async function setCartQuantity(user: User, dishId: string, quantity: number) {
  const id = normaliseId(dishId, "D");
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY_PER_DISH) {
    throw new CommerceError("quantity_limit", `Quantity must be a whole number from 0 to ${MAX_QTY_PER_DISH}.`);
  }
  const rows =
    quantity === 0
      ? await sql`DELETE FROM cart_items WHERE user_id = ${user.id} AND dish_id = ${id} RETURNING dish_id`
      : await sql`UPDATE cart_items SET quantity = ${quantity} WHERE user_id = ${user.id} AND dish_id = ${id} RETURNING dish_id`;
  if (!rows.length) throw new CommerceError("not_found", `${id} is not in your cart.`);
  return viewCart(user);
}

export async function clearCart(user: User) {
  await sql`DELETE FROM cart_items WHERE user_id = ${user.id}`;
  return viewCart(user);
}
