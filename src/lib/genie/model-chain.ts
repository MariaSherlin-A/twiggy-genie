// Try language models in order: if one fails before it starts answering, the
// same call goes to the next. Pure (no provider imports), so it is unit-tested.
//
// A model that reports a usage limit is skipped until the time the provider
// gives ("Please try again in 7m12s"), so later calls don't each waste a
// round trip on it first. In the v2 eval that waste doubled the median wait.
// The cooldowns live in the server instance's memory: a cold start forgets
// them, which only costs one extra failed call.
import type { LanguageModelV3 } from "@ai-sdk/provider";
import { wrapLanguageModel } from "ai";

export type NamedModel = { id: string; model: LanguageModelV3 };

const DAY_DEFAULT_MS = 30 * 60_000;
const MINUTE_DEFAULT_MS = 60_000;
const MAX_COOLDOWN_MS = 6 * 60 * 60_000;

/** How long to skip a model after this error; 0 if it is not a usage limit or a lasting refusal. */
export function cooldownMs(error: unknown): number {
  const m = error instanceof Error ? error.message : String(error ?? "");
  // A refusal that won't clear by itself (no billing, a bad key): skip the model
  // for the longest time. Live, Gemini answered every call with a 403 "free
  // tier is not available for this project" before Groq got the call.
  if (/permission.?denied|billing|free tier is not available|api key not valid|invalid api key|\b40[13]\b/i.test(m)) return MAX_COOLDOWN_MS;
  if (!/rate.?limit|too many requests|quota|\b429\b/i.test(m)) return 0;
  const wait = m.match(/try again in\s+((?:\d+(?:\.\d+)?\s*(?:ms|h|m|s)\s*)+)/i);
  if (wait) {
    let ms = 0;
    const UNIT: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1000, ms: 1 };
    for (const [, n, unit] of wait[1].matchAll(/(\d+(?:\.\d+)?)\s*(ms|h|m|s)/gi)) ms += Number(n) * UNIT[unit.toLowerCase()];
    // Under a minute, wait the default minute: per-minute windows refill gradually.
    if (ms > 0) return Math.min(Math.max(Math.ceil(ms), MINUTE_DEFAULT_MS), MAX_COOLDOWN_MS);
  }
  return /per day|\(TPD\)|\(RPD\)|daily/i.test(m) ? DAY_DEFAULT_MS : MINUTE_DEFAULT_MS;
}

export function chainModels(
  models: NamedModel[],
  onFallback?: (error: unknown, next: string) => void,
  opts: { now?: () => number; cooldowns?: Map<string, number> } = {},
) {
  const now = opts.now ?? Date.now;
  const until = opts.cooldowns ?? sharedCooldowns;
  let servedId = models[0].id;
  const served = () => servedId;
  if (models.length === 1) return { model: models[0].model, served };

  async function attempt<T>(call: (m: LanguageModelV3, isFirst: boolean) => PromiseLike<T>): Promise<T> {
    const t = now();
    const ready = models.filter((m) => (until.get(m.id) ?? 0) <= t);
    // If every model is cooling down, try them all anyway: a limit may have cleared early.
    const order = ready.length ? ready : models;
    let error: unknown;
    for (const [i, m] of order.entries()) {
      if (i > 0) onFallback?.(error, m.id);
      servedId = m.id;
      try {
        return await call(m.model, m.id === models[0].id);
      } catch (e) {
        error = e;
        const ms = cooldownMs(e);
        if (ms) until.set(m.id, now() + ms);
      }
    }
    throw error;
  }

  const model = wrapLanguageModel({
    model: models[0].model,
    middleware: {
      specificationVersion: "v3",
      wrapStream: ({ doStream, params }) => attempt((m, isFirst) => (isFirst ? doStream() : m.doStream(params))),
      wrapGenerate: ({ doGenerate, params }) => attempt((m, isFirst) => (isFirst ? doGenerate() : m.doGenerate(params))),
    },
  });
  return { model, served };
}

const sharedCooldowns = new Map<string, number>();
