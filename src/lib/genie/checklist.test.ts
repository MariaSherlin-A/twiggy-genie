import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildVocabulary, matchItems, orderStep, parseEdit, planTurn, type CartItem } from "./checklist";

const rs = JSON.parse(readFileSync("data/restaurants.json", "utf8")) as { cuisine: string }[];
const ds = JSON.parse(readFileSync("data/dishes.json", "utf8")) as { name: string }[];
const vocabulary = buildVocabulary(rs.map((r) => r.cuisine), ds.map((d) => d.name));

const DOSA: CartItem = { dish_id: "D2114", name: "Mysore Masala Dosa (Regular)", quantity: 1, price: 272 };
const PANEER: CartItem = { dish_id: "D0105", name: "Paneer Butter Masala (Regular)", quantity: 1, price: 250 };
const NAAN: CartItem = { dish_id: "D0110", name: "Butter Naan", quantity: 2, price: 60 };

const plan = (text: string, cart: CartItem[] = [], extra: Partial<Parameters<typeof planTurn>[0]> = {}) =>
  planTurn({ text, saidYes: false, cart, previewId: null, askedLastTurn: false, vocabulary, ...extra });

describe("parseEdit", () => {
  it.each([
    ["make it two", { type: "set", quantity: 2 }],
    ["Make it 3", { type: "set", quantity: 3 }],
    ["change the naan to 4", { type: "set", quantity: 4 }],
    ["just one", { type: "set", quantity: 1 }],
    ["one more", { type: "add", quantity: 1 }],
    ["2 more naan", { type: "add", quantity: 2 }],
    ["ek aur", { type: "add", quantity: 1 }],
    ["double it", { type: "double" }],
    ["remove the naan", { type: "remove" }],
    ["naan hatao", { type: "remove" }],
    ["swap the paneer", { type: "swap", target: "swap the paneer", replacement: null }],
    ["swap the paneer for dal makhani", { type: "swap", target: "paneer", replacement: "dal makhani" }],
    ["replace paneer with chole", { type: "swap", target: "paneer", replacement: "chole" }],
    ["paneer ki jagah dal", { type: "swap", target: "paneer", replacement: "dal" }],
    ["2", { type: "pick", index: 2 }],
    ["the first one", { type: "pick", index: 1 }],
  ])("%s", (text, expected) => {
    expect(parseEdit(text)).toEqual(expected);
  });

  it.each(["chicken biryani for two", "something nice", "order 10 paneer biryanis for the office", "where is my order"])(
    "%s is not an edit",
    (text) => expect(parseEdit(text)).toBeNull(),
  );
});

describe("matchItems", () => {
  it("finds the named item", () => expect(matchItems("swap the paneer", [PANEER, NAAN])).toEqual([PANEER]));
  it("'it' means the only item", () => expect(matchItems("make it two", [DOSA])).toEqual([DOSA]));
  it("'it' with two items is ambiguous", () => expect(matchItems("make it two", [PANEER, NAAN])).toEqual([]));
  it("'butter' alone matches both", () => expect(matchItems("make the butter one 3", [PANEER, NAAN])).toHaveLength(2));
});

describe("planTurn: the G13 conversations", () => {
  it("'make it two' with one item sets quantity 2 and re-previews", () => {
    const p = plan("make it two", [DOSA]);
    expect(p.mode).toBe("act");
    expect(p.note).toContain("Set Mysore Masala Dosa (Regular) (D2114) to quantity 2");
    expect(p.note).toContain("preview_order again");
  });

  it("'make it two' with an empty cart asks one question (intents 11, 18, 25, 32, 39)", () => {
    const p = plan("make it two");
    expect(p).toMatchObject({ mode: "ask", reason: "nothing_to_change" });
  });

  it("'make it two' with two items asks which one", () => {
    expect(plan("make it two", [PANEER, NAAN])).toMatchObject({ mode: "ask", reason: "which_item", options: [PANEER.name, NAAN.name] });
  });

  it("'make the naan 4' with two items acts on the naan", () => {
    expect(plan("make the naan 4", [PANEER, NAAN]).note).toContain("Butter Naan (D0110) to quantity 4");
  });

  it("'one more naan' adds to the current quantity", () => {
    expect(plan("one more naan", [PANEER, NAAN]).note).toContain("to quantity 3");
  });

  it("'swap the paneer' without a replacement offers options in one question", () => {
    const p = plan("swap the paneer", [PANEER, NAAN]);
    expect(p).toMatchObject({ mode: "act", kind: "swap" });
    expect(p.note).toContain("get_menu");
    expect(p.note).toContain("Don't change the cart yet");
  });

  it("'swap the paneer for dal makhani' removes and adds, keeping the quantity", () => {
    const p = plan("swap the paneer for dal makhani", [PANEER, NAAN]);
    expect(p.note).toContain('for "dal makhani"');
    expect(p.note).toContain("update_cart_item D0105 quantity 0");
    expect(p.note).toMatch(/add_to_cart the replacement with quantity \d/);
    expect(p.note).toContain("preview_order");
  });

  it("'something nice' asks one question (intent 4)", () => {
    expect(plan("something nice")).toMatchObject({ mode: "ask", reason: "vague_request" });
  });

  it("never asks twice in a row", () => {
    expect(plan("something nice", [], { askedLastTurn: true })).toMatchObject({ mode: "act" });
    expect(plan("make it two", [PANEER, NAAN], { askedLastTurn: true }).note).toContain("do not ask again");
  });

  it("specific requests act (intents 1, 5, 8)", () => {
    for (const text of [
      "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
      "order 10 paneer biryanis for the office",
      "chicken biryani for two",
      "I want dosa",
      "show me south indian food",
    ])
      expect(plan(text).mode, text).toBe("act");
  });

  it("over 10 of a dish explains the limit", () => {
    expect(plan("make it 12", [DOSA]).note).toContain("limit is 10");
  });

  it("'2' after a numbered list picks option 2, not quantity 2", () => {
    expect(plan("2", [DOSA], { lastReplyHadOptions: true }).note).toContain("picked option 2");
    expect(plan("2", [DOSA]).note).toContain("to quantity 2");
  });
});

describe("planTurn: the yes gate", () => {
  it("yes with a current preview → place that preview only", () => {
    const p = plan("haan", [DOSA], { saidYes: true, previewId: "CNF-AB12CD34" });
    expect(p).toMatchObject({ mode: "act", kind: "confirm", confirmationId: "CNF-AB12CD34" });
  });
  it("yes without a preview → nothing to confirm", () => {
    expect(plan("yes", [DOSA], { saidYes: true })).toMatchObject({ mode: "act", kind: "nothing_to_confirm" });
  });
});

describe("orderStep", () => {
  it("tracks browsing → cart → previewed → placed", () => {
    expect(orderStep([], null, false)).toBe("browsing");
    expect(orderStep([DOSA], null, false)).toBe("cart");
    expect(orderStep([DOSA], "CNF-1", false)).toBe("previewed");
    expect(orderStep([], null, true)).toBe("placed");
  });
});

describe("all 40 dataset intents (fresh user, empty cart)", () => {
  const intents = JSON.parse(readFileSync("data/intents.json", "utf8")) as { id: number; text: string; expect: Record<string, unknown> }[];
  it.each(intents.map((i) => [i.id, i.text, !!i.expect.asks_clarifying_question] as const))(
    "intent %i: %s → ask=%s",
    (_id, text, shouldAsk) => {
      expect(plan(text).mode === "ask").toBe(shouldAsk);
    },
  );
});

describe("replyLanguage", () => {
  it("reads the language from the user's own message", async () => {
    const { replyLanguage } = await import("./checklist");
    expect(replyLanguage("something nice")).toBe("English");
    expect(replyLanguage("swap the paneer for Dal Makhani")).toBe("English");
    expect(replyLanguage("make it two")).toBe("English");
    expect(replyLanguage("kuch spicy chahiye 300 ke andar")).toBe("Hinglish");
    expect(replyLanguage("paneer hatao, dal makhani ki jagah")).toBe("Hinglish");
    expect(replyLanguage("मुझे डोसा चाहिए")).toBe("Hindi");
  });
});

describe("ask turns never invite made-up dishes", () => {
  it("tells the model not to name dishes or prices when tools are off", async () => {
    const { planTurn } = await import("./checklist");
    const plan = planTurn({ text: "something nice", saidYes: false, cart: [], previewId: null, askedLastTurn: false, lastReplyHadOptions: false, vocabulary: new Set(["dosa"]) });
    expect(plan.mode).toBe("ask");
    expect(plan.note).toMatch(/name NO dishes, restaurants, prices or times/);
  });
});

describe("planTurn: 'my usual' (plan G16, memory)", async () => {
  const { planTurn } = await import("./checklist");
  const base = { saidYes: false, cart: [], previewId: null, askedLastTurn: false, vocabulary: new Set<string>() };
  const usual = {
    restaurant: { name: "Sweet Corner 85" },
    items: [
      { dish_id: "D2114", name: "Mysore Masala Dosa (Regular)", quantity: 2 },
      { dish_id: "D2120", name: "Peanut Chutney", quantity: 1, not_available: "contains peanut (your allergen)" },
    ],
    can_reorder: true,
  };
  it.each(["my usual", "Order my usual from Sweet Corner 85", "same as last time", "repeat my last order", "wahi wala order"])("%j reorders the usual", (text) => {
    const p = planTurn({ ...base, text, usual });
    expect(p).toMatchObject({ mode: "act", kind: "request" });
    expect(p.note).toContain("add_to_cart D2114 × 2");
    expect(p.note).not.toContain("D2120 ×");
    expect(p.note).toContain("Peanut Chutney (contains peanut");
  });
  it("says so when there is no history", () => {
    expect(planTurn({ ...base, text: "my usual", usual: null }).note).toMatch(/no past orders/);
  });
  it("says why when it can't be reordered", () => {
    expect(planTurn({ ...base, text: "my usual", usual: { ...usual, can_reorder: false, why_not: "restaurant is closed" } }).note).toMatch(/restaurant is closed/);
  });
});

describe("parseEdit: phrased picks", () => {
  it.each([
    ["Go with your first suggestion.", 1],
    ["I'll take the second option", 2],
    ["the first one", 1],
    ["pehla wala", 1],
  ])("%s → option %s", (text, index) => {
    expect(parseEdit(text)).toEqual({ type: "pick", index });
  });
});

describe("planTurn: a pick resolved in code", () => {
  it("names the dish, id and quantity, and says to preview", () => {
    const plan = planTurn({
      text: "the first one",
      saidYes: false,
      cart: [],
      previewId: null,
      askedLastTurn: false,
      lastReplyHadOptions: true,
      vocabulary: new Set<string>(),
      resolvePick: () => ({ dish_id: "D2114", name: "Hyderabadi Chicken Biryani", restaurant: "Tiffin Express 76", price: 228 }),
      quantity: 2,
    });
    expect(plan.mode).toBe("act");
    expect(plan.note).toContain('dish_id "D2114" and quantity 2');
    expect(plan.note).toContain("preview_order");
  });

  it("asks for a vague request with exactly one question mark", () => {
    const plan = planTurn({ text: "something nice", saidYes: false, cart: [], previewId: null, askedLastTurn: false, vocabulary: new Set(["dosa"]) });
    expect(plan.note).toContain("exactly one question mark");
  });
});
