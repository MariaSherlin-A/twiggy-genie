import { describe, expect, it } from "vitest";
import dishesJson from "../../../data/dishes.json";
import { soundKey, wordMatches } from "./rules";

describe("soundKey: spelling variants of Indian food words", () => {
  it.each([
    ["paneer", "panir"],
    ["biryani", "briyani"],
    ["biryani", "biriyani"],
    ["makhani", "makhni"],
    ["daal", "dal"],
    ["tikka", "tika"],
  ])("%s ≈ %s", (a, b) => expect(soundKey(a)).toBe(soundKey(b)));

  it("keeps different dishes apart", () => {
    expect(soundKey("paneer")).not.toBe(soundKey("pakora"));
    expect(soundKey("biryani")).not.toBe(soundKey("burger"));
    expect(soundKey("dosa")).not.toBe(soundKey("idli"));
    expect(soundKey("chilli")).not.toBe(soundKey("chole"));
  });
});

describe("wordMatches", () => {
  it("matches exact words and plurals as before", () => {
    expect(wordMatches("paneer tikka north indian", "paneer")).toBe(true);
    expect(wordMatches("veg momo chinese", "momos")).toBe(true);
  });

  it("matches a misspelt dish word by sound (owner test: speech gave 'Panir biryani')", () => {
    expect(wordMatches("paneer tikka north indian", "panir")).toBe(true);
    expect(wordMatches("hyderabadi biryani biryani", "briyani")).toBe(true);
  });

  it("doesn't fuzz short words or unrelated dishes", () => {
    expect(wordMatches("dal makhani", "dl")).toBe(false);
    expect(wordMatches("masala dosa south indian", "panir")).toBe(false);
  });

  it("finds real paneer dishes in the dataset from 'panir'", () => {
    const names = (dishesJson as { name: string }[]).map((d) => d.name.toLowerCase());
    expect(names.filter((n) => wordMatches(n, "panir")).length).toBe(names.filter((n) => n.includes("paneer")).length);
  });
});
