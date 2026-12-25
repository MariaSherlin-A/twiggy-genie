import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { spendLimit, spendLimitIn } from "./turn";

const user = (text: string, i = 0): UIMessage => ({ id: `u${i}`, role: "user", parts: [{ type: "text", text }] });
const bot = (text: string, i = 0): UIMessage => ({ id: `a${i}`, role: "assistant", parts: [{ type: "text", text }] });

describe("spendLimitIn", () => {
  it("reads money limits in English and Hinglish", () => {
    expect(spendLimitIn("a vegetarian dinner without dairy under 350")).toBe(350);
    expect(spendLimitIn("order something spicy under 300 that arrives in 30 minutes")).toBe(300);
    expect(spendLimitIn("a dessert under ₹150")).toBe(150);
    expect(spendLimitIn("budget of rs 500")).toBe(500);
    expect(spendLimitIn("kuch spicy 300 ke andar")).toBe(300);
  });
  it("ignores times and quantities", () => {
    expect(spendLimitIn("arrives in under 30 minutes")).toBeNull();
    expect(spendLimitIn("order 10 paneer biryanis for the office")).toBeNull();
    expect(spendLimitIn("chicken biryani for two")).toBeNull();
  });
  it("notices when the user lifts the limit", () => {
    expect(spendLimitIn("ok, going over the budget is fine")).toBe("lifted");
    expect(spendLimitIn("no limit, just get the best one")).toBe("lifted");
  });
});

describe("spendLimit (whole chat)", () => {
  it("keeps the limit from an earlier message", () => {
    expect(spendLimit([user("a dinner under 350", 1), bot("Here are 3 options", 1), user("the first one", 2)])).toBe(350);
  });
  it("uses the newest limit, and a lift clears it", () => {
    expect(spendLimit([user("under 300", 1), user("actually under 500", 2)])).toBe(500);
    expect(spendLimit([user("under 300", 1), user("no limit", 2)])).toBeNull();
  });
  it("is null when no limit was said", () => {
    expect(spendLimit([user("chicken biryani for two")])).toBeNull();
  });
});
