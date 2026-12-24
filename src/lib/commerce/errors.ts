// A refusal the caller should show to the user (or the agent should explain).
// `code` is stable for evals and the agent; `message` is plain English.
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
  | "cannot_cancel";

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
};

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
    return { error: this.message, code: this.code, ...(this.details ? { details: this.details } : {}) };
  }
}
