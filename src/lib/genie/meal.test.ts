import { describe, expect, it } from "vitest";
import { mealNow } from "./meal";

const ist = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 25, hh, mm) - 330 * 60_000);

describe("mealNow", () => {
  it("follows the clock in India, not UTC", () => {
    expect(mealNow(ist(8)).meal).toBe("breakfast");
    expect(mealNow(ist(13)).meal).toBe("lunch");
    expect(mealNow(ist(17, 30)).meal).toBe("snack");
    expect(mealNow(ist(20)).meal).toBe("dinner");
    expect(mealNow(ist(1)).meal).toBe("late night");
  });
  it("switches at the edges", () => {
    expect(mealNow(ist(10, 59)).meal).toBe("breakfast");
    expect(mealNow(ist(11, 0)).meal).toBe("lunch");
    expect(mealNow(ist(23, 0)).meal).toBe("late night");
  });
});
