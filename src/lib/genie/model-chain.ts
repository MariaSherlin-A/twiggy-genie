// Try language models in order: if one fails before it starts answering, the
// same call goes to the next. Pure (no provider imports), so it is unit-tested.
import type { LanguageModelV3 } from "@ai-sdk/provider";
import { wrapLanguageModel } from "ai";

export type NamedModel = { id: string; model: LanguageModelV3 };

export function chainModels(models: NamedModel[], onFallback?: (error: unknown, next: string) => void) {
  let servedId = models[0].id;
  const served = () => servedId;
  if (models.length === 1) return { model: models[0].model, served };

  async function attempt<T>(first: () => PromiseLike<T>, rest: (m: LanguageModelV3) => PromiseLike<T>): Promise<T> {
    servedId = models[0].id;
    try {
      return await first();
    } catch (e) {
      let error = e;
      for (const next of models.slice(1)) {
        onFallback?.(error, next.id);
        servedId = next.id;
        try {
          return await rest(next.model);
        } catch (e2) {
          error = e2;
        }
      }
      throw error;
    }
  }

  const model = wrapLanguageModel({
    model: models[0].model,
    middleware: {
      specificationVersion: "v3",
      wrapStream: ({ doStream, params }) => attempt(doStream, (m) => m.doStream(params)),
      wrapGenerate: ({ doGenerate, params }) => attempt(doGenerate, (m) => m.doGenerate(params)),
    },
  });
  return { model, served };
}
