import type { LanguageModelV3Prompt } from "@ai-sdk/provider";
import { afterEach, describe, expect, it } from "vitest";
import { nextStep, scriptedModelEnabled } from "./scripted-model";

const user = (text: string) => ({ role: "user" as const, content: [{ type: "text" as const, text }] });
const tool = (toolName: string, data: unknown) => ({
  role: "tool" as const,
  content: [
    {
      type: "tool-result" as const,
      toolCallId: "c1",
      toolName,
      output: { type: "content" as const, value: [{ type: "text" as const, text: JSON.stringify(data) }] },
    },
  ],
});
const SEARCH = {
  ok: true,
  results: [
    { name: "Sweet Corner 85", top_dishes: [{ id: "D2114", name: "Mysore Masala Dosa (Regular)", price: 272, eta_minutes: 24 }] },
    { name: "Dosa Junction 97", top_dishes: [{ id: "D2421", name: "Chole Bhature (Special)", price: 286, eta_minutes: 29 }] },
  ],
};

describe("scripted test model", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it("is never enabled on the production deployment", () => {
    process.env.GENIE_TEST_MODEL = "scripted";
    process.env.VERCEL_ENV = "production";
    expect(scriptedModelEnabled()).toBe(false);
    process.env.VERCEL_ENV = "preview";
    expect(scriptedModelEnabled()).toBe(true);
    delete process.env.GENIE_TEST_MODEL;
    expect(scriptedModelEnabled()).toBe(false);
  });

  it("turns intent 1 into a search with the right filters", () => {
    const p: LanguageModelV3Prompt = [user("order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian")];
    expect(nextStep(p).call).toEqual({ name: "search_restaurants", input: { max_price: 300, max_eta_minutes: 30, min_spice: 3 } });
  });

  it("lists options after the search, then adds and previews the picked one", () => {
    const listed = nextStep([user("spicy under 300"), tool("search_restaurants", SEARCH)]);
    expect(listed.text).toContain("1. **Mysore Masala Dosa (Regular)**");
    const history = [user("spicy under 300"), tool("search_restaurants", SEARCH)];
    expect(nextStep([...history, user("the first one")]).call).toEqual({ name: "add_to_cart", input: { dish_id: "D2114", quantity: 1, replace_cart: true } });
    expect(nextStep([...history, user("the first one"), tool("add_to_cart", { ok: true, total: 272 })]).call?.name).toBe("preview_order");
  });

  it("places the order only on a yes, with the previewed confirmation id", () => {
    const history = [user("first"), tool("preview_order", { ok: true, confirmation_id: "CNF-ABC", total: 272 })];
    expect(nextStep([...history, user("yes")]).call).toEqual({ name: "place_order", input: { confirmation_id: "CNF-ABC" } });
    expect(nextStep([...history, user("no, change it")]).call?.name).not.toBe("place_order");
  });

  it("passes a refusal on in plain words", () => {
    const step = nextStep([user("yes"), tool("place_order", { ok: false, code: "preview_expired", message: "That preview expired." })]);
    expect(step.text).toBe("I couldn't do that: That preview expired.");
  });
});
