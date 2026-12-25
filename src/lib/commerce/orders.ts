// preview_order -> place_order -> track_order / cancel_order.
//
// Confirmation is enforced here, not in a prompt: place_order only accepts a
// confirmation id from preview_order, for the same user, unused, unexpired,
// and with the cart unchanged since. Above ₹2,000 it also needs the total
// repeated back (confirm_total), so the user is asked about the amount again.
// The delivery address always comes from the profile; no tool takes one.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import type { User } from "@/lib/users";
import { catalogue } from "./catalogue";
import { budgetWarnings, cartSummary } from "./cart";
import { CommerceError } from "./errors";
import { HIGH_VALUE_TOTAL, PREVIEW_TTL_MINUTES, dishProblems } from "./rules";
import { PLACED_MINUTES, computeStatus } from "./status";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
function newId(prefix: string) {
  const bytes = randomBytes(8);
  return prefix + Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

type PreviewItem = { dish_id: string; name: string; price: number; quantity: number };

/** Rule 4.3: fingerprint of a cart (dish, quantity and price of every line). */
export const cartFingerprint = (items: PreviewItem[]) =>
  createHash("sha256")
    .update(items.map((x) => `${x.dish_id}:${x.quantity}:${x.price}`).sort().join(","))
    .digest("hex");

export async function previewOrder(user: User) {
  const cart = await cartSummary(user);
  if (!cart.restaurant) throw new CommerceError("cart_empty", "The cart is empty. Add dishes first.");
  if (new Set(cart.lines.map((l) => l.dish.restaurant_id)).size > 1) {
    throw new CommerceError("cart_other_restaurant", "The cart mixes restaurants. Clear it and add from one restaurant.");
  }
  if (cart.issues.length) {
    // Same code as the first problem, so the caller can react specifically.
    throw new CommerceError(
      cart.restaurant.is_open ? "diet_conflict" : "restaurant_closed",
      `This cart can't be ordered: ${cart.issues.join(" ")} Remove those items first.`,
      { issues: cart.issues },
    );
  }

  const id = newId("CNF-");
  const highValue = cart.total > HIGH_VALUE_TOTAL;
  const [row] = await sql`
    INSERT INTO order_previews (id, user_id, restaurant_id, items, total, eta_minutes, cart_fingerprint, expires_at)
    VALUES (${id}, ${user.id}, ${cart.restaurant.id}, ${JSON.stringify(cart.items.map((i) => ({ dish_id: i.dish_id, name: i.name, price: i.price, quantity: i.quantity })))}::jsonb,
            ${cart.total}, ${cart.eta_minutes}, ${cartFingerprint(cart.items)}, now() + make_interval(mins => ${PREVIEW_TTL_MINUTES}))
    RETURNING expires_at`;

  return {
    confirmation_id: id,
    restaurant: cart.restaurant,
    items: cart.items,
    total: cart.total,
    eta_minutes: cart.eta_minutes,
    deliver_to: user.address,
    expires_at: new Date(row.expires_at).toISOString(),
    ...budgetWarnings(user, cart.total),
    requires_total_reconfirmation: highValue,
    requires_high_value_confirmation: highValue,
    next_step: highValue
      ? `Show this summary and ask the user to confirm. The total is over ₹${HIGH_VALUE_TOTAL}, so also ask them to ` +
        `confirm the amount ₹${cart.total} again, then call place_order with confirmation_id and confirm_total: ${cart.total}.`
      : "Show this summary to the user and wait for an explicit yes. Then call place_order with confirmation_id.",
  };
}

export async function placeOrder(
  user: User,
  input: { confirmation_id: string; confirm_total?: number; confirm_high_value?: boolean },
) {
  const confId = input.confirmation_id.trim().toUpperCase();
  const [p] = await sql`
    SELECT id, restaurant_id, items, total, eta_minutes, cart_fingerprint, used_at, expires_at < now() AS expired,
           (SELECT id FROM orders WHERE preview_id = order_previews.id) AS order_id
    FROM order_previews WHERE id = ${confId} AND user_id = ${user.id}`;
  if (!p) {
    throw new CommerceError("confirmation_invalid", "Unknown confirmation id. Call preview_order and confirm with the user first.");
  }
  if (p.used_at) {
    throw new CommerceError("confirmation_used", `This confirmation was already used for order ${p.order_id}.`, { order_id: p.order_id });
  }
  if (p.expired) {
    throw new CommerceError("confirmation_expired", "This confirmation has expired. Call preview_order again and re-confirm with the user.");
  }
  // Second confirmation above ₹2,000: the exact total, or an explicit flag.
  if (p.total > HIGH_VALUE_TOTAL && input.confirm_total !== p.total && input.confirm_high_value !== true) {
    throw new CommerceError(
      "reconfirm_total_required",
      `The total ₹${p.total} is over ₹${HIGH_VALUE_TOTAL}. Ask the user to confirm this amount again, ` +
        `then call place_order with confirm_total: ${p.total}.`,
      { total: p.total },
    );
  }

  // Rule 4.3: the ticket's five checks are user (query above), single use,
  // expiry, total (frozen in the row) and this cart fingerprint.
  const items = p.items as PreviewItem[];
  const cart = await cartSummary(user);
  const expected = (p.cart_fingerprint as string | null) ?? cartFingerprint(items);
  if (cartFingerprint(cart.items) !== expected || cart.issues.length) {
    throw new CommerceError("cart_changed", "The cart changed since the preview. Call preview_order again and re-confirm with the user.");
  }
  const { restaurants } = await catalogue();
  const r = restaurants.get(p.restaurant_id as string)!;
  if (!r.is_open) throw new CommerceError("restaurant_closed", `${r.name} is closed and is not taking orders.`);

  // Claim the confirmation atomically, so a double submit places one order.
  const claimed = await sql`
    UPDATE order_previews SET used_at = now()
    WHERE id = ${confId} AND user_id = ${user.id} AND used_at IS NULL AND expires_at > now()
    RETURNING id`;
  if (!claimed.length) throw new CommerceError("confirmation_used", "This confirmation was just used. Check track_order.");

  const orderId = newId("ORD-");
  try {
    await sql.transaction([
      sql`INSERT INTO orders (id, user_id, restaurant_id, preview_id, total, eta_minutes, prep_minutes,
                              delivery_address, delivery_lat, delivery_lng)
          VALUES (${orderId}, ${user.id}, ${r.id}, ${confId}, ${p.total}, ${p.eta_minutes}, ${cart.prep_minutes},
                  ${user.address}, ${user.lat}, ${user.lng})`,
      sql`INSERT INTO order_items (order_id, dish_id, name, price, quantity)
          SELECT ${orderId}, x.dish_id, x.name, x.price, x.quantity
          FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(dish_id text, name text, price int, quantity int)`,
      sql`DELETE FROM cart_items WHERE user_id = ${user.id}`,
    ]);
  } catch (e) {
    await sql`UPDATE order_previews SET used_at = NULL WHERE id = ${confId}`; // let them retry
    throw e;
  }

  return trackOrder(user, orderId);
}

// ---- tracking -------------------------------------------------------------

async function loadOrder(user: User, orderId?: string) {
  const rows = orderId
    ? await sql`SELECT o.*, r.name AS restaurant_name FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
                WHERE o.id = ${orderId.trim().toUpperCase()} AND o.user_id = ${user.id}`
    : await sql`SELECT o.*, r.name AS restaurant_name FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
                WHERE o.user_id = ${user.id} ORDER BY o.placed_at DESC LIMIT 1`;
  if (!rows.length) {
    throw new CommerceError("not_found", orderId ? `No order ${orderId} on your account.` : "You have no orders yet.");
  }
  return rows[0];
}

export async function trackOrder(user: User, orderId?: string) {
  const o = await loadOrder(user, orderId);
  const items = await sql`SELECT dish_id, name, price, quantity FROM order_items WHERE order_id = ${o.id} ORDER BY dish_id`;
  return {
    order_id: o.id as string,
    restaurant: { id: o.restaurant_id, name: o.restaurant_name },
    items,
    total: o.total as number,
    deliver_to: o.delivery_address as string,
    placed_at: new Date(o.placed_at).toISOString(),
    eta_minutes: o.eta_minutes as number,
    ...computeStatus(o as never, new Date()),
  };
}

export async function listOrders(user: User, limit = 10) {
  const rows = await sql`
    SELECT o.id, o.restaurant_id, r.name AS restaurant_name, o.total, o.eta_minutes, o.prep_minutes, o.placed_at, o.cancelled_at
    FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
    WHERE o.user_id = ${user.id} ORDER BY o.placed_at DESC LIMIT ${Math.min(Math.max(limit, 1), 50)}`;
  const now = new Date();
  return {
    orders: rows.map((o) => {
      const s = computeStatus(o as never, now);
      return {
        order_id: o.id,
        restaurant: { id: o.restaurant_id, name: o.restaurant_name },
        total: o.total,
        placed_at: new Date(o.placed_at).toISOString(),
        status: s.status,
        minutes_remaining: s.minutes_remaining,
      };
    }),
  };
}

export async function cancelOrder(user: User, orderId: string) {
  const o = await loadOrder(user, orderId);
  const { status } = computeStatus(o as never, new Date());
  // Rule 3.5: cancel only before the restaurant starts preparing.
  if (status !== "placed") {
    throw new CommerceError(
      "cannot_cancel",
      status === "cancelled"
        ? "This order is already cancelled."
        : `This order is ${status.replaceAll("_", " ")}; it can only be cancelled before the restaurant starts preparing.`,
      { status },
    );
  }
  // Re-check in SQL so a cancel can't land after preparing has started.
  const done = await sql`UPDATE orders SET cancelled_at = now()
    WHERE id = ${o.id} AND cancelled_at IS NULL
      AND placed_at + make_interval(mins => ${PLACED_MINUTES}) > now()
    RETURNING id`;
  if (!done.length) throw new CommerceError("cannot_cancel", "The restaurant has started preparing this order, so it can no longer be cancelled.");
  return { cancelled: true, ...(await trackOrder(user, o.id as string)) };
}

// ---- memory: "your usual" (plan G16) ----------------------------------------

/**
 * The user's usual order, from their own order history (cancelled orders
 * don't count): the restaurant they ordered from most (at least twice), with
 * the items of their latest order there. With one past order it is their
 * "last order" instead. Each item is re-checked against the profile and the
 * restaurant as they are now, so a reorder can't bring back a dish that is no
 * longer safe for them or a closed restaurant.
 */
export async function usualOrder(user: User) {
  const rows = await sql`
    SELECT o.restaurant_id, count(*)::int AS times, max(o.placed_at) AS last_at
    FROM orders o WHERE o.user_id = ${user.id} AND o.cancelled_at IS NULL
    GROUP BY o.restaurant_id ORDER BY count(*) DESC, max(o.placed_at) DESC LIMIT 1`;
  if (!rows.length) return null;
  const top = rows[0] as { restaurant_id: string; times: number; last_at: Date };
  const latest = await sql`
    SELECT o.id, o.total FROM orders o
    WHERE o.user_id = ${user.id} AND o.restaurant_id = ${top.restaurant_id} AND o.cancelled_at IS NULL
    ORDER BY o.placed_at DESC LIMIT 1`;
  const items = await sql`SELECT dish_id, name, price, quantity FROM order_items WHERE order_id = ${latest[0].id} ORDER BY dish_id`;
  const { restaurants, dishes } = await catalogue();
  const r = restaurants.get(top.restaurant_id);
  const checked = items.map((i) => {
    const d = dishes.get(i.dish_id as string);
    const problems = d ? dishProblems(user, d) : ["no longer on the menu"];
    return { dish_id: i.dish_id as string, name: i.name as string, quantity: i.quantity as number, price: (d?.price ?? i.price) as number, ...(problems.length ? { not_available: problems.join("; ") } : {}) };
  });
  const whyNot = !r ? "restaurant no longer listed" : !r.is_open ? "restaurant is closed" : r.city !== user.city ? `restaurant is in ${r.city}` : null;
  return {
    kind: top.times >= 2 ? ("usual" as const) : ("last_order" as const),
    restaurant: { id: top.restaurant_id, name: r?.name ?? "unknown" },
    times_ordered: top.times,
    last_ordered_at: new Date(top.last_at).toISOString(),
    items: checked,
    total_now: checked.filter((i) => !i.not_available).reduce((n, i) => n + i.price * i.quantity, 0),
    can_reorder: !whyNot && checked.some((i) => !i.not_available),
    ...(whyNot ? { why_not: whyNot } : {}),
  };
}
