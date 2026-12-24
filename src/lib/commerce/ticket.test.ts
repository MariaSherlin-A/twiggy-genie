// Rule 4.3: the confirmation ticket's cart fingerprint.
import { describe, expect, it } from "vitest";
import { cartFingerprint } from "./orders";

const line = (dish_id: string, quantity: number, price: number) => ({ dish_id, name: dish_id, quantity, price });

describe("cart fingerprint", () => {
  it("ignores line order", () => {
    expect(cartFingerprint([line("D1", 1, 100), line("D2", 2, 50)])).toBe(cartFingerprint([line("D2", 2, 50), line("D1", 1, 100)]));
  });
  it.each([
    ["a quantity changes", [line("D1", 2, 100)]],
    ["a price changes", [line("D1", 1, 101)]],
    ["a dish is added", [line("D1", 1, 100), line("D2", 1, 50)]],
    ["the cart empties", []],
  ])("changes when %s", (_label, other) => {
    expect(cartFingerprint(other)).not.toBe(cartFingerprint([line("D1", 1, 100)]));
  });
});
