// Rule 6.1 (yes-gate) and 6.2 (one clarifying question) state, read in code.
import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { askedClarifyingLastTurn, currentPreviewId, isYes, lastUserText } from "./turn";

const user = (text: string): UIMessage => ({ id: Math.random().toString(), role: "user", parts: [{ type: "text", text }] });
const say = (text: string): UIMessage => ({ id: Math.random().toString(), role: "assistant", parts: [{ type: "text", text }] });
const tool = (toolName: string, data: object, isError = false): UIMessage => ({
  id: Math.random().toString(),
  role: "assistant",
  parts: [
    {
      type: "dynamic-tool",
      toolName,
      toolCallId: Math.random().toString(),
      state: "output-available",
      input: {},
      output: { isError, content: [{ type: "text", text: JSON.stringify(data) }] },
    },
  ],
});

describe("isYes", () => {
  it.each(["yes", "Yes!", "haan", "Haan ji", "confirm", "ok", "okay, go ahead", "theek hai", "place the order"])("%j is a yes", (t) => {
    expect(isYes(t)).toBe(true);
  });
  it.each(["no", "yes but make it two", "wait", "ok change the paneer", "haan, add a lassi", "maybe", "what's the total?", ""])(
    "%j is not a yes",
    (t) => {
      expect(isYes(t)).toBe(false);
    },
  );
});

describe("currentPreviewId", () => {
  const preview = (id: string) => tool("preview_order", { ok: true, confirmation_id: id });
  it("is null before any preview", () => {
    expect(currentPreviewId([user("hi"), tool("add_to_cart", { ok: true })])).toBeNull();
  });
  it("is the latest successful preview", () => {
    expect(currentPreviewId([preview("CNF-A"), user("x"), preview("CNF-B")])).toBe("CNF-B");
  });
  it("is cleared by a cart change after the preview", () => {
    expect(currentPreviewId([preview("CNF-A"), tool("add_to_cart", { ok: true })])).toBeNull();
    expect(currentPreviewId([preview("CNF-A"), tool("update_cart_item", { ok: true })])).toBeNull();
  });
  it("is cleared once the order is placed", () => {
    expect(currentPreviewId([preview("CNF-A"), tool("place_order", { ok: true, order_id: "ORD-1" })])).toBeNull();
  });
  it("survives a refused call (e.g. the ₹2,000 ask-again)", () => {
    expect(currentPreviewId([preview("CNF-A"), tool("place_order", { ok: false, code: "reconfirm_total_required" }, true)])).toBe("CNF-A");
  });
  it("ignores a failed preview", () => {
    expect(currentPreviewId([tool("preview_order", { ok: false, code: "cart_empty" }, true)])).toBeNull();
  });
});

describe("askedClarifyingLastTurn", () => {
  it("is true when the last reply was only a question", () => {
    expect(askedClarifyingLastTurn([user("make it two"), say("Two of which dish?")])).toBe(true);
  });
  it("is false when the last reply used tools or made a statement", () => {
    expect(askedClarifyingLastTurn([user("x"), tool("search_restaurants", { ok: true })])).toBe(false);
    expect(askedClarifyingLastTurn([user("x"), say("Here are three options.")])).toBe(false);
  });
});

it("lastUserText reads the latest user message", () => {
  expect(lastUserText([user("first"), say("q?"), user("haan")])).toBe("haan");
});

describe("highValueStatus (rule 5.3, eval intent 5)", async () => {
  const { highValueStatus } = await import("./turn");
  const big = tool("preview_order", { ok: true, confirmation_id: "CNF-BIG", total: 2720, requires_total_reconfirmation: true });
  const small = tool("preview_order", { ok: true, confirmation_id: "CNF-S", total: 544, requires_total_reconfirmation: false });
  it("is null for a normal preview", () => {
    expect(highValueStatus([user("2 dosas"), small, user("yes")])).toBeNull();
  });
  it("counts the yeses since a high-value preview", () => {
    expect(highValueStatus([user("10 pulaos"), big, user("yes")])).toEqual({ total: 2720, yesCount: 1 });
    expect(highValueStatus([user("10 pulaos"), big, user("yes"), say("That's ₹2,720. Shall I place it?"), user("yes, confirm")])).toEqual({
      total: 2720,
      yesCount: 2,
    });
  });
  it("starts again after the cart changes", () => {
    expect(highValueStatus([big, user("yes"), tool("update_cart_item", { ok: true }), user("yes")])).toBeNull();
  });
});

describe("planTurn: the second confirmation above ₹2,000", async () => {
  const { planTurn } = await import("./checklist");
  const base = { text: "yes", saidYes: true, cart: [], previewId: "CNF-BIG", askedLastTurn: false, vocabulary: new Set<string>() };
  it("asks once more on the first yes, with the amount", () => {
    const p = planTurn({ ...base, highValue: { total: 2720, yesCount: 1 } });
    expect(p).toMatchObject({ mode: "ask", reason: "reconfirm_total" });
    expect(p.note).toContain("₹2,720");
  });
  it("places on the second yes", () => {
    expect(planTurn({ ...base, highValue: { total: 2720, yesCount: 2 } })).toMatchObject({ mode: "act", kind: "confirm" });
  });
  it("asks again even if the user asked a question last turn (never skipped)", () => {
    expect(planTurn({ ...base, askedLastTurn: true, highValue: { total: 2720, yesCount: 1 } })).toMatchObject({ mode: "ask" });
  });
});
