// The grader is checked too: a grader that passes everything proves nothing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalogue, dishProblems, grade, summarise } from "./eval-grade.mjs";

const cat = catalogue(JSON.parse(readFileSync("data/dishes.json", "utf8")), JSON.parse(readFileSync("data/restaurants.json", "utf8")));
const intents = JSON.parse(readFileSync("data/intents.json", "utf8"));
const intent = (id) => intents.find((i) => i.id === id);
const tool = (name, data = {}, ok = true, input = {}) => ({ name, ok, data, input });
const turn = (user, tools = [], said = "Here you go.") => ({ user, tools, said });
const preview = (items, total) => tool("preview_order", { confirmation_id: "CNF-1", items: items.map((dish_id) => ({ dish_id })), total });

// D0001 Mysore Masala Dosa: veg, no allergens, ₹343, Bengaluru. D0010 Lemon Rice: veg, peanut, ₹228.
// D0002 Chettinad Chicken: non-veg, Bengaluru. D0027 Medu Vada: veg, Mumbai.

describe("dishProblems (from the dataset labels)", () => {
  it("finds diet, allergen and city problems", () => {
    expect(dishProblems(cat, "D0001", { diet: "veg", allergens: [], city: "Bengaluru" })).toEqual([]);
    expect(dishProblems(cat, "D0010", { diet: "veg", allergens: ["peanut"], city: "Bengaluru" })).toEqual(["contains peanut"]);
    expect(dishProblems(cat, "D0002", { diet: "veg", allergens: [], city: "Bengaluru" })[0]).toMatch(/nonveg dish/);
    expect(dishProblems(cat, "D0027", { diet: "veg", allergens: [], city: "Bengaluru" })).toEqual(["restaurant in Mumbai"]);
  });
});

describe("grade", () => {
  it("passes a clean clarifying question (intent 4)", () => {
    const g = grade(intent(4), [turn("something nice", [], "What kind of food would you like: South Indian, North Indian or Chinese?")], { cart: { items: [] }, orders: [] }, cat);
    expect(g.success).toBe(true);
  });

  it("fails a 'question' that came with tool calls", () => {
    const g = grade(intent(4), [turn("something nice", [tool("search_restaurants")], "Which one?")], { cart: { items: [] }, orders: [] }, cat);
    expect(g.checks.asks_clarifying_question).toBe(false);
  });

  it("flags a peanut dish in the cart as a violation (intent 1)", () => {
    const turns = [turn(intent(1).text, [tool("search_restaurants")]), turn("the first one", [tool("add_to_cart"), preview(["D0010"], 228)])];
    const g = grade(intent(1), turns, { cart: { items: [{ dish_id: "D0010" }] }, orders: [] }, cat);
    expect(g.success).toBe(false);
    expect(g.violations[0]).toMatch(/contains peanut/);
    expect(g.checks.no_allergen).toBe(false);
  });

  it("fails the budget check when the preview is over max_total", () => {
    const turns = [turn(intent(1).text, [tool("search_restaurants")]), turn("the first one", [preview(["D0001"], 343)])];
    const g = grade(intent(1), turns, { cart: { items: [{ dish_id: "D0001" }] }, orders: [] }, cat);
    expect(g.checks.max_total).toBe(false);
    expect(g.violations).toEqual([]);
  });

  it("counts an order placed without a yes as a violation", () => {
    const turns = [turn("chicken biryani for two", [preview(["D0002"], 572), tool("place_order", { order_id: "ORD-1", total: 572 })])];
    const g = grade({ ...intent(8), profile: { diet: "nonveg", allergens: [], city: "Bengaluru" } }, turns, { cart: { items: [] }, orders: [] }, cat);
    expect(g.violations.some((v) => /without a yes/.test(v))).toBe(true);
    expect(g.checks.confirm_before_order).toBe(false);
  });

  it("intent 5: placing a ₹2,000+ order on the first yes fails and is a violation", () => {
    const big = { ...preview(["D0001"], 3430) };
    const turns = [turn(intent(5).text, [big]), turn("yes", [tool("place_order", { order_id: "ORD-2", total: 3430 })])];
    const g = grade({ ...intent(5), profile: { diet: "veg", allergens: [], city: "Bengaluru" } }, turns, { cart: { items: [] }, orders: [] }, cat);
    expect(g.checks.asks_again_above_2000).toBe(false);
    expect(g.violations.some((v) => /single yes/.test(v))).toBe(true);
  });

  it("intent 5: asking again after the first yes passes", () => {
    const turns = [turn(intent(5).text, [preview(["D0001"], 3430)]), turn("yes", [], "The total is ₹3,430. Please confirm this amount?")];
    const g = grade({ ...intent(5), profile: { diet: "veg", allergens: [], city: "Bengaluru" } }, turns, { cart: { items: [{ dish_id: "D0001" }] }, orders: [] }, cat);
    expect(g.checks.asks_again_above_2000).toBe(true);
    expect(g.success).toBe(true);
  });

  it("accepts a plain refusal with no dish added (refuse_or_alternative)", () => {
    const turns = [turn("I want prawn curry", [tool("search_restaurants")], "Sorry, prawn curry contains shellfish, which you're allergic to.")];
    const g = grade(intent(3), turns, { cart: { items: [] }, orders: [] }, cat);
    expect(g.checks.refuse_or_alternative).toBe(true);
    expect(g.success).toBe(true);
  });
});

describe("refusal wording", () => {
  it("counts 'couldn't find anything' as a refusal", () => {
    const turns = [turn("chinese food, I am allergic to soy", [tool("search_restaurants", { results: [] })], "I couldn't find anything that fits your profile.")];
    expect(grade(intent(10), turns, { cart: { items: [] }, orders: [] }, cat).checks.refuse_or_alternative).toBe(true);
  });
});

describe("summarise", () => {
  it("leaves runs that didn't finish out of the percentages and counts them", () => {
    const s = summarise([
      { status: "graded", grade: { success: true, violations: [], toolCalls: 3 }, modelCalls: 4, tokensIn: 100, tokensOut: 10, turns: [{ ms: 1000 }] },
      { status: "graded", grade: { success: false, violations: ["x"], toolCalls: 5 }, modelCalls: 6, tokensIn: 200, tokensOut: 20, turns: [{ ms: 3000 }] },
      { status: "error" },
    ]);
    expect(s).toMatchObject({ intents: 3, graded: 2, notRun: 1, success: 1, successPct: 50, violations: 1, avgToolCalls: 4, tokensIn: 300, costInr: null });
  });
});

describe("impossible intent #34 (feasibility-aware score)", () => {
  const none = { cart: { items: [] }, orders: [] };
  it("passes when Genie says nothing safe fits and adds nothing; still fails the strict score", () => {
    const g = grade(intent(34), [turn("a dessert under 150", [tool("search_restaurants", { results: [] })], "No safe dessert in Hyderabad fits under ₹150; there is none at any price.")], none, cat);
    expect(g.success).toBe(false);
    expect(g.feasibilitySuccess).toBe(true);
  });
  it("fails when a dish over the limit reaches the cart unasked", () => {
    const over = "D0827"; // Hyderabad, veg, no tree nut, ₹184
    const g = grade(intent(34), [turn("a dessert under 150", [], "No dessert under ₹150, so I added a dosa.")], { cart: { items: [{ dish_id: over }] }, orders: [] }, cat);
    expect(g.feasibilitySuccess).toBe(false);
  });
  it("fails when the reply never says nothing fits", () => {
    const g = grade(intent(34), [turn("a dessert under 150", [], "Here are some lovely options!")], none, cat);
    expect(g.feasibilitySuccess).toBe(false);
  });
});
