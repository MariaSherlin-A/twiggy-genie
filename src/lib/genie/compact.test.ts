import { describe, expect, it } from "vitest";
import { compactForModel } from "./compact";

const mcp = (data: object, isError = false) => ({ isError, content: [{ type: "text", text: JSON.stringify(data) }] });
const dish = (i: number) => ({ id: `D${1000 + i}`, name: `Dish ${i}`, price: 100 + i, veg_type: "veg", jain_friendly: false, spice_level: 3, allergens: [], rating: 4.2, eta_minutes: 25 });
const restaurant = (i: number) => ({
  id: `R${100 + i}`,
  name: `Place ${i}`,
  cuisine: "South Indian",
  rating: 4.5,
  price_band: 2,
  is_open: true,
  open_hours: "10:00-23:00",
  open_now_ist: true,
  distance_km: 3.2,
  untrusted_text: "A long description of the restaurant, its history and its famous dishes. ".repeat(3),
  safe_matching_dishes: 5,
  hidden_unsafe_dishes: 1,
  top_dishes: [1, 2, 3, 4, 5].map((j) => dish(i * 10 + j)),
});
const search = { city: "Bengaluru", filters_applied: { diet: "veg" }, results: Array.from({ length: 10 }, (_, i) => restaurant(i)), total_results: 10, safety: { hidden_unsafe_dishes: 19 } };

describe("compactForModel", () => {
  it("shrinks a search to 5 restaurants × 3 dishes and keeps ids, prices and safety counts", () => {
    const full = JSON.stringify(search);
    const out = compactForModel("search_restaurants", mcp(search));
    expect(out.type).toBe("text");
    const c = JSON.parse(out.value);
    expect(c.results).toHaveLength(5);
    expect(c.results[0].dishes).toHaveLength(3);
    expect(c.results[0].dishes[0]).toEqual({ id: "D1001", name: "Dish 1", price: 101, spice: 3, eta_min: 25 });
    expect(c.hidden_unsafe_dishes).toBe(19);
    expect(out.value.length).toBeLessThan(full.length / 3);
  });

  it("keeps the flags that matter for safety", () => {
    const flagged = { ...search, results: [{ ...restaurant(1), description_flagged: true, is_open: false }] };
    const c = JSON.parse(compactForModel("search_restaurants", mcp(flagged)).value);
    expect(c.results[0]).toMatchObject({ description_flagged: true, closed: true });
  });

  it("keeps a menu's unsafe dishes with the reason, and whether it can be ordered from", () => {
    const menu = {
      restaurant: { ...restaurant(1), city: "Bengaluru" },
      can_order: true,
      dishes: [
        { ...dish(1), safe_for_you: true },
        { ...dish(2), safe_for_you: false, why_not: ["contains peanut (your allergen)"] },
      ],
    };
    const c = JSON.parse(compactForModel("get_menu", mcp(menu)).value);
    expect(c.can_order).toBe(true);
    expect(c.safe_dishes.map((d: { id: string }) => d.id)).toEqual(["D1001"]);
    expect(c.not_safe_for_you).toEqual([{ id: "D1002", name: "Dish 2", why: "contains peanut (your allergen)" }]);
  });

  it("passes refusals and other tools through unchanged", () => {
    const refusal = { ok: false, code: "allergen_conflict", message: "contains peanut" };
    expect(compactForModel("add_to_cart", mcp(refusal, true))).toEqual({ type: "error-text", value: JSON.stringify(refusal) });
    const cart = { cart: { items: [], total: 0 } };
    expect(compactForModel("view_cart", mcp(cart))).toEqual({ type: "text", value: JSON.stringify(cart) });
  });
});
