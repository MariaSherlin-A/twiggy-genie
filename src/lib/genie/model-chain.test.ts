import type { LanguageModelV3 } from "@ai-sdk/provider";
import { generateText } from "ai";
import { describe, expect, it } from "vitest";
import { chainModels, cooldownMs } from "./model-chain";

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
    const c = chainModels([{ id: "a", model: fake("a", "fail") }, { id: "b", model: fake("b", "fail") }], undefined, { cooldowns: new Map() });
    await expect(generateText({ model: c.model, prompt: "hi", maxRetries: 0 })).rejects.toThrow(/b: rate limit/);
  });

  it("skips a rate-limited model on later calls until its cooldown ends", async () => {
    let t = 0;
    const calls: string[] = [];
    const counted = (id: string, behaviour: "ok" | "fail") => {
      const m = fake(id, behaviour);
      const gen = m.doGenerate.bind(m);
      m.doGenerate = (async (p: Parameters<typeof gen>[0]) => (calls.push(id), gen(p))) as typeof m.doGenerate;
      return m;
    };
    const c = chainModels(
      [
        { id: "a", model: counted("a", "fail") },
        { id: "b", model: counted("b", "ok") },
      ],
      undefined,
      { now: () => t, cooldowns: new Map() },
    );
    await generateText({ model: c.model, prompt: "hi", maxRetries: 0 });
    await generateText({ model: c.model, prompt: "hi", maxRetries: 0 });
    expect(calls).toEqual(["a", "b", "b"]); // a is skipped on the second call
    t = 61_000; // the default per-minute cooldown has passed
    await generateText({ model: c.model, prompt: "hi", maxRetries: 0 });
    expect(calls).toEqual(["a", "b", "b", "a", "b"]);
  });
});

describe("cooldownMs", () => {
  it("skips a model for 6 hours after a refusal that won't clear (no billing, bad key)", () => {
    expect(cooldownMs(new Error("[403 PERMISSION_DENIED] The Gemini API free tier is not available for this project."))).toBe(6 * 60 * 60_000);
    expect(cooldownMs(new Error("API key not valid. Please pass a valid API key."))).toBe(6 * 60 * 60_000);
    expect(cooldownMs(new Error("Internal server error"))).toBe(0);
  });

  it("reads Groq's wait time", () => {
    const e = new Error("Rate limit reached for model `openai/gpt-oss-120b` on tokens per day (TPD): Limit 200000, Used 198645. Please try again in 7m12.5s. Need more tokens?");
    expect(cooldownMs(e)).toBe(432_500);
    expect(cooldownMs(new Error("Rate limit reached ... Please try again in 1h2m3s."))).toBe(3_723_000);
    expect(cooldownMs(new Error("Rate limit reached on tokens per minute (TPM). Please try again in 950ms"))).toBe(60_000);
  });
  it("falls back to 30 minutes for a daily limit and 1 minute otherwise", () => {
    expect(cooldownMs(new Error("Rate limit reached on tokens per day (TPD)"))).toBe(30 * 60_000);
    expect(cooldownMs(new Error("429 Too Many Requests"))).toBe(60_000);
  });
  it("is 0 for other errors", () => {
    expect(cooldownMs(new Error("Service unavailable, overloaded"))).toBe(0);
  });
});
