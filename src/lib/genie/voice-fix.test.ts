import { describe, expect, it } from "vitest";
import dishesJson from "../../../data/dishes.json";
import { fixFoodWords, menuWords } from "./voice-fix";

const vocab = menuWords((dishesJson as { name: string }[]).map((d) => d.name));

describe("fixFoodWords", () => {
  it("puts back the menu's spelling (owner test: speech gave 'Panir biryani')", () => {
    expect(fixFoodWords("Panir biryani", vocab)).toBe("Paneer biryani");
    expect(fixFoodWords("i want briyani under 300", vocab)).toBe("i want biryani under 300");
  });

  it("leaves correct words, ordinary English and numbers alone", () => {
    const s = "Something spicy under 300 rupees please, delivered quickly";
    expect(fixFoodWords(s, vocab)).toBe(s);
    expect(fixFoodWords("Paneer tikka", vocab)).toBe("Paneer tikka");
  });

  it("builds the vocabulary from dish names", () => {
    expect(vocab).toContain("paneer");
    expect(vocab.every((w) => w.length >= 4)).toBe(true);
  });
});
