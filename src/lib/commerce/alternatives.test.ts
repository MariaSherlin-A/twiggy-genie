// Closest-kind alternatives and over-limit options, on the real dataset (eval intents 5 and 34).
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { User } from "@/lib/users";

vi.mock("@/lib/commerce/catalogue", async () => {
  const rs = JSON.parse(readFileSync("data/restaurants.json", "utf8")).map((r: Record<string, unknown>) => ({ has_injection: false, ...r }));
  const ds = JSON.parse(readFileSync("data/dishes.json", "utf8"));
  const restaurants = new Map(rs.map((r: { id: string }) => [r.id, r]));
  const dishes = new Map(ds.map((d: { id: string }) => [d.id, d]));
  const dishesByRestaurant = new Map<string, unknown[]>();
  for (const d of ds) dishesByRestaurant.set(d.restaurant_id, [...(dishesByRestaurant.get(d.restaurant_id) ?? []), d]);
  return { catalogue: async () => ({ restaurants, dishes, dishesByRestaurant }), normaliseId: (s: string) => s };
});

let searchRestaurants: typeof import("./browse").searchRestaurants;
let closeness: typeof import("./browse").closeness;
beforeAll(async () => ({ searchRestaurants, closeness } = await import("./browse")));

const user = (city: string, lat: number, lng: number, extra: Partial<User> = {}) =>
  ({ id: "u", email: "t@t", name: null, city, lat, lng, diet: "veg", allergens: [], budget: null, address: "City centre", ...extra }) as unknown as User;

describe("closeness", () => {
  it("scores the dish asked for, then stand-in kinds", () => {
    expect(closeness("Paneer Tikka", ["paneer", "biryani"])).toBe(2);
    expect(closeness("Jeera Rice", ["paneer", "biryani"])).toBe(1);
    expect(closeness("Vada Pav", ["paneer", "biryani"])).toBe(0);
    expect(closeness("Gulab Jamun (Regular)", ["dessert"])).toBe(1);
  });
});

describe("alternatives when nothing matches", () => {
  it("paneer biryani in Pune (none exists): closest kinds first", async () => {
    const r = await searchRestaurants(user("Pune", 18.5116, 73.8745, { budget: 400 }), { query: "paneer biryani" });
    expect(r.nothing_matched).toBe(true);
    const alts = (r as { alternatives: { name: string; price: number }[] }).alternatives;
    expect(alts.length).toBeGreaterThan(0);
    expect(closeness(alts[0].name, ["paneer", "biryani"])).toBeGreaterThan(0);
  });

  it("dessert under 150 in Hyderabad, veg, tree-nut allergy (none exists): the cheapest safe dishes over the limit, labelled as a different kind", async () => {
    const r = await searchRestaurants(user("Hyderabad", 17.3892, 78.4804, { allergens: ["tree_nut"] }), { query: "dessert", max_price: 150 });
    expect(r.nothing_matched).toBe(true);
    expect((r as { alternatives: unknown[] }).alternatives).toEqual([]); // nothing safe of any kind at ₹150 or less
    const over = (r as { over_limit_options?: { price: number; over_limit_by: number; same_kind: boolean }[] }).over_limit_options ?? [];
    expect(over.length).toBeGreaterThan(0);
    for (const o of over) expect(o.price).toBeGreaterThan(150);
    expect(over[0].over_limit_by).toBe(over[0].price - 150);
    expect(over[0].same_kind).toBe(false); // no safe dessert in Hyderabad at any price
    expect(String((r as { hint?: string }).hint)).toContain("at any price");
  });
});
