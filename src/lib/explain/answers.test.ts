import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { ANSWERS, findAnswer } from "./answers";

describe("prepared answers", () => {
  it("leads with the three questions the walkthrough names", () => {
    expect(ANSWERS.slice(0, 3).map((a) => a.id)).toEqual(["confirmation-id", "ask-vs-act", "eval-failure"]);
  });
  it("has unique ids", () => {
    expect(new Set(ANSWERS.map((a) => a.id)).size).toBe(ANSWERS.length);
  });
  it("links only to files that exist", () => {
    for (const a of ANSWERS) for (const c of a.code) expect(existsSync(c.path), c.path).toBe(true);
  });
  it.each([
    ["why is the confirmation id in code?", "confirmation-id"],
    ["how does it decide when to ask a clarifying question", "ask-vs-act"],
    ["what broke in your evals", "eval-failure"],
    ["why not just use the system prompt", "rules-in-prompt"],
    ["what about prompt injection", "injection"],
    ["how do peanut allergies work", "allergens"],
    ["why 39 and 40", "two-scores"],
    ["how does the MCP auth token work", "mcp-auth"],
  ])("%s → %s", (q, id) => {
    expect(findAnswer(q)?.id).toBe(id);
  });
  it("returns null for an unrelated question", () => {
    expect(findAnswer("what's the weather")).toBeNull();
  });
});
