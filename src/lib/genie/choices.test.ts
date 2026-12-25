import { describe, expect, it } from "vitest";
import { askChoices } from "./choices";
import type { Plan } from "./checklist";

const R = [
  { city: "Delhi", cuisine: "Chinese", is_open: true },
  { city: "Delhi", cuisine: "North Indian", is_open: true },
  { city: "Delhi", cuisine: "North Indian", is_open: true },
  { city: "Delhi", cuisine: "Seafood", is_open: false },
  { city: "Pune", cuisine: "Biryani", is_open: true },
];
const ask = (reason: string, options: string[] = []) => ({ mode: "ask", reason, options, note: "" }) as unknown as Plan;

describe("askChoices", () => {
  it("lists only open cuisines in the user's city, most restaurants first", () => {
    const c = askChoices(ask("vague_request"), R, "Delhi");
    expect(c?.kind).toBe("cuisine");
    expect(c?.options.map((o) => o.label)).toEqual(["North Indian", "Chinese"]);
    expect(c?.options[0].send).toBe("North Indian, please");
  });

  it("offers the cart items when a change is ambiguous", () => {
    const c = askChoices(ask("which_item", ["Paneer Tikka", "Dal Makhani"]), R, "Delhi");
    expect(c?.options.map((o) => o.send)).toEqual(["The Paneer Tikka", "The Dal Makhani"]);
  });

  it("offers yes / no for the second confirmation above ₹2,000", () => {
    expect(askChoices(ask("reconfirm_total"), R, "Delhi")?.options[0].send).toMatch(/^Yes/);
  });

  it("gives nothing for act turns, an empty cart question, or a city with no open restaurants", () => {
    expect(askChoices({ mode: "act", kind: "request", note: "" } as unknown as Plan, R, "Delhi")).toBeNull();
    expect(askChoices(ask("nothing_to_change"), R, "Delhi")).toBeNull();
    expect(askChoices(ask("vague_request"), R, "Chennai")).toBeNull();
  });
});
