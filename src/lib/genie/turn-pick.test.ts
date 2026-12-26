import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { requestedQuantity, resolvePick } from "./turn";

const user = (text: string): UIMessage => ({ id: Math.random().toString(), role: "user", parts: [{ type: "text", text }] });
const out = (data: Record<string, unknown>) => ({ content: [{ type: "text", text: JSON.stringify({ ok: true, ...data }) }] });
const assistant = (text: string, tools: { name: string; data: Record<string, unknown> }[] = []): UIMessage =>
  ({
    id: Math.random().toString(),
    role: "assistant",
    parts: [
      ...tools.map((t, i) => ({ type: "dynamic-tool", toolName: t.name, toolCallId: `c${i}`, state: "output-available", input: {}, output: out(t.data) })),
      { type: "text", text },
    ],
  }) as unknown as UIMessage;

const dish = (id: string, name: string, price: number) => ({ id, name, price, safe_for_you: true });
const search = {
  name: "search_restaurants",
  data: {
    results: [
      { name: "Tiffin Junction 90", is_open: true, top_dishes: [dish("D1", "Medu Vada (Special)", 341), dish("D2", "Idli Sambar", 272)] },
      { name: "Dragon Hub 66", is_open: true, top_dishes: [dish("D3", "Veg Hakka Noodles", 250)] },
    ],
  },
};

describe("resolvePick", () => {
  it("a numbered line that names only a restaurant gives its best safe dish, within the limit", () => {
    const m = [user("jain food"), assistant("Options:\n1. **Tiffin Junction 90** (23 min)\n   - Medu Vada (Special): ₹341\n2. **Dragon Hub 66**", [search])];
    expect(resolvePick(m, 1)?.dish_id).toBe("D1");
    expect(resolvePick(m, 1, 300)?.dish_id).toBe("D2");
    expect(resolvePick(m, 2)?.dish_id).toBe("D3");
  });

  it("a numbered line that names a dish gives that dish", () => {
    const m = [user("x"), assistant("1. Idli Sambar from Tiffin Junction 90 · ₹272\n2. Veg Hakka Noodles · ₹250", [search])];
    expect(resolvePick(m, 1)?.dish_id).toBe("D2");
    expect(resolvePick(m, 2)?.dish_id).toBe("D3");
  });

  it("reads options from an earlier reply's tools when the last reply listed them in text only", () => {
    const m = [user("x"), assistant("searching", [search]), user("hmm"), assistant("1. Veg Hakka Noodles from Dragon Hub 66\n2. Idli Sambar")];
    expect(resolvePick(m, 1)?.dish_id).toBe("D3");
  });

  it("without a numbered list, uses the alternatives in order", () => {
    const alt = { name: "search_restaurants", data: { nothing_matched: true, results: [], alternatives: [{ ...dish("A1", "Fruit Custard", 100), restaurant: "Desi Cafe 55" }] } };
    expect(resolvePick([user("x"), assistant("Nothing matched.", [alt])], 1)?.dish_id).toBe("A1");
  });

  it("matches a dish named without its size, preferring the price on the line (eval v4, intent 5)", () => {
    const alt = {
      name: "search_restaurants",
      data: {
        nothing_matched: true,
        results: [],
        alternatives: [
          { ...dish("A2", "Chilli Paneer (Combo)", 184), restaurant: "Dosa Point 35" },
          { ...dish("A1", "Chilli Paneer (Regular)", 341), restaurant: "Dosa Point 35" },
          { ...dish("A3", "Paneer Butter Masala", 228), restaurant: "Tadka 9" },
        ],
      },
    };
    const m = [user("order 10 paneer biryanis"), assistant("No paneer biryani here. Safe alternatives:\n1. Chilli Paneer (₹341, 26 mins)\n2. Paneer Butter Masala (₹228)", [alt])];
    expect(resolvePick(m, 1)?.dish_id).toBe("A1");
    expect(resolvePick(m, 2)?.dish_id).toBe("A3");
  });

  it("returns null when nothing was offered", () => {
    expect(resolvePick([user("x"), assistant("Hi! What would you like?")], 1)).toBeNull();
  });
});

describe("requestedQuantity", () => {
  it.each([
    ["chicken biryani for two", 2],
    ["order 10 paneer biryanis for the office", 10],
    ["3 masala dosas please", 3],
    ["something spicy under 300 that arrives in 30 minutes", null],
    ["a dessert under 150", null],
    ["do you have dosa", null],
    ["order 25 samosas", 10],
  ])("%s → %s", (text, n) => {
    expect(requestedQuantity([user(text)])).toBe(n);
  });

  it("keeps the request's quantity across a follow-up", () => {
    expect(requestedQuantity([user("chicken biryani for two"), assistant("1. ..."), user("the first one")])).toBe(2);
  });
});

import { onlyStatedFilters, userNumbers } from "./turn";

describe("onlyStatedFilters", () => {
  it("drops a price cap the user never said (profile budget ÷ quantity)", () => {
    const said = userNumbers([user("order 10 paneer biryanis for the office")]);
    expect(onlyStatedFilters({ query: "paneer biryani", max_price: 40 }, said, null)).toEqual({ input: { query: "paneer biryani" }, dropped: ["max_price 40"] });
  });
  it("keeps the numbers the user did say, and their chat limit", () => {
    const said = userNumbers([user("something spicy under 300 that arrives in 30 minutes")]);
    expect(onlyStatedFilters({ max_price: 300, max_eta_minutes: 30 }, said, null).dropped).toEqual([]);
    expect(onlyStatedFilters({ max_price: 350 }, new Set(), 350).dropped).toEqual([]);
  });
});
