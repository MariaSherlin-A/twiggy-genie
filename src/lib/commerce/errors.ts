// A refusal the caller should show to the user (or the agent should explain).
// Rule 4.2: tools never crash; a refusal is { ok: false, code, message, suggestion }.
// `code` is stable for evals and the agent; `message` is plain English;
// `suggestion` says what to do next.
export type CommerceErrorCode =
  | "not_found"
  | "restaurant_closed"
  | "wrong_city"
  | "diet_conflict"
  | "allergen_conflict"
  | "cart_other_restaurant"
  | "cart_empty"
  | "cart_changed"
  | "quantity_limit"
  | "confirmation_invalid"
  | "confirmation_expired"
  | "confirmation_used"
  | "reconfirm_total_required"
  | "cannot_cancel"
  | "await_user_confirmation"
  | "over_user_limit"
  | "internal";

const STATUS: Record<CommerceErrorCode, number> = {
  not_found: 404,
  restaurant_closed: 409,
  wrong_city: 409,
  diet_conflict: 422,
  allergen_conflict: 422,
  cart_other_restaurant: 409,
  cart_empty: 409,
  cart_changed: 409,
  quantity_limit: 422,
  confirmation_invalid: 404,
  confirmation_expired: 410,
  confirmation_used: 409,
  reconfirm_total_required: 428,
  cannot_cancel: 409,
  await_user_confirmation: 409,
  over_user_limit: 422,
  internal: 500,
};

export const SUGGESTION: Record<CommerceErrorCode, string> = {
  not_found: "Use search_restaurants or get_menu to find a valid id.",
  restaurant_closed: "Offer an open restaurant from search_restaurants instead.",
  wrong_city: "Search restaurants in the user's own city.",
  diet_conflict: "Offer a dish marked safe_for_you in get_menu instead.",
  allergen_conflict: "Offer a dish marked safe_for_you in get_menu instead.",
  cart_other_restaurant: "Ask the user whether to empty the cart; if yes, retry with replace_cart: true.",
  cart_empty: "Add dishes with add_to_cart first.",
  cart_changed: "Call preview_order again and get the user's yes on the new summary.",
  quantity_limit: "Use a quantity from 1 to 10.",
  confirmation_invalid: "Call preview_order, show it to the user and wait for their yes.",
  confirmation_expired: "Call preview_order again and get the user's yes.",
  confirmation_used: "This order was already placed; use track_order.",
  reconfirm_total_required: "Ask the user to confirm the amount once more, then retry with confirm_high_value: true.",
  cannot_cancel: "Use track_order to show the user where the order is.",
  await_user_confirmation: "Show the preview and wait for the user's yes in their next message.",
  over_user_limit: "Pick a cheaper dish or a smaller quantity, or ask the user whether to go over their limit.",
  internal: "Try again in a moment.",
};

export const refusalJSON = (code: CommerceErrorCode, message: string, details?: Record<string, unknown>) => ({
  ok: false as const,
  code,
  message,
  suggestion: SUGGESTION[code],
  ...(details ? { details } : {}),
});

export class CommerceError extends Error {
  readonly status: number;
  constructor(
    readonly code: CommerceErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = STATUS[code];
  }
  toJSON() {
    return refusalJSON(this.code, this.message, this.details);
  }
}
