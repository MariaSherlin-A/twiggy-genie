import type { LanguageModelV3 } from "@ai-sdk/provider";
import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { chainModels } from "./model-chain";

function fake(id: string, behaviour: "ok" | "fail"): LanguageModelV3 {
  return {
    specificationVersion: "v3",
    provider: "test",
    modelId: id,
    supportedUrls: {},
    async doGenerate() {
      if (behaviour === "fail") throw new Error(`${id}: rate limit`);
      return {
        content: [{ type: "text", text: `from ${id}` }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      };
    },
    async doStream() {
      throw new Error("not used");
    },
  } as unknown as LanguageModelV3;
}

describe("chainModels", () => {
  it("uses the first model when it works", async () => {
    const c = chainModels([{ id: "a", model: fake("a", "ok") }, { id: "b", model: fake("b", "ok") }]);
    const r = await generateText({ model: c.model, prompt: "hi", maxRetries: 0 });
    expect(r.text).toBe("from a");
    expect(c.served()).toBe("a");
  });

  it("falls through to the next working model and reports which one answered", async () => {
    const switched: string[] = [];
    const c = chainModels(
      [
        { id: "a", model: fake("a", "fail") },
        { id: "b", model: fake("b", "fail") },
        { id: "c", model: fake("c", "ok") },
      ],
      (_e, next) => switched.push(next),
    );
    const r = await generateText({ model: c.model, prompt: "hi", maxRetries: 0 });
    expect(r.text).toBe("from c");
    expect(c.served()).toBe("c");
    expect(switched).toEqual(["b", "c"]);
  });

  it("throws the last error when every model fails", async () => {
    const c = chainModels([{ id: "a", model: fake("a", "fail") }, { id: "b", model: fake("b", "fail") }]);
    await expect(generateText({ model: c.model, prompt: "hi", maxRetries: 0 })).rejects.toThrow(/b: rate limit/);
  });
});
