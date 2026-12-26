import { describe, expect, it } from "vitest";
import { formatDuration, picksFrom } from "./parts";

const dish = (id: string, extra = {}) => ({ id, name: `Dish ${id}`, price: 200, veg_type: "veg", spice_level: 2, rating: 4.2, eta_minutes: 30, ...extra });

describe("picksFrom", () => {
  it("takes one top dish from each open restaurant, at most 3", () => {
    const data = {
      results: [
        { name: "A", is_open: true, top_dishes: [dish("1"), dish("2")] },
        { name: "Closed", is_open: false, top_dishes: [dish("3")] },
        { name: "B", is_open: true, top_dishes: [dish("4")] },
        { name: "C", is_open: true, top_dishes: [] },
        { name: "D", is_open: true, top_dishes: [dish("5")] },
        { name: "E", is_open: true, top_dishes: [dish("6")] },
      ],
    };
    expect(picksFrom(data).map((p) => [p.id, p.restaurant])).toEqual([["1", "A"], ["4", "B"], ["5", "D"]]);
  });

  it("uses the safe alternatives when nothing matched", () => {
    const data = { nothing_matched: true, results: [{ name: "X", top_dishes: [dish("9")] }], alternatives: [dish("7", { restaurant: "R" })] };
    expect(picksFrom(data).map((p) => p.id)).toEqual(["7"]);
  });

  it("offers the over-limit options, marked, when nothing safe fits the limit", () => {
    const over = [1, 2, 3, 4].map((n) => dish(`O${n}`, { restaurant: "R", price: 150 + n * 10, over_limit_by: n * 10, same_kind: false }));
    const data = { nothing_matched: true, results: [], alternatives: [], over_limit_options: over };
    expect(picksFrom(data, 150).map((p) => [p.id, p.over_limit_by])).toEqual([["O1", 10], ["O2", 20], ["O3", 30]]);
  });

  it("prefers alternatives under the limit over the over-limit options", () => {
    const data = { nothing_matched: true, alternatives: [dish("A", { restaurant: "R" })], over_limit_options: [dish("O", { restaurant: "R", over_limit_by: 5 })] };
    expect(picksFrom(data).map((p) => p.id)).toEqual(["A"]);
  });

  it("prefers dishes within the budget", () => {
    const data = { results: [{ name: "A", top_dishes: [dish("1", { price: 409 }), dish("2", { price: 250 })] }, { name: "B", top_dishes: [dish("3", { price: 500 })] }] };
    expect(picksFrom(data, 300).map((p) => p.id)).toEqual(["2", "3"]);
    expect(picksFrom(data).map((p) => p.id)).toEqual(["1", "3"]);
  });

  it("shows nothing when the search found nothing", () => {
    expect(picksFrom({ results: [] })).toEqual([]);
    expect(picksFrom({})).toEqual([]);
  });
});

describe("formatDuration", () => {
  it("reads naturally", () => {
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(95)).toBe("1 min 35 s");
  });
});
