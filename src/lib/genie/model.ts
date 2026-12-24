// Genie's language model: Gemini first, Groq as fallback.
// The fallback is a middleware: if the primary model fails to start a
// response (rate limit, outage, bad key), the same call goes to the fallback.
// Errors after streaming has begun are not retried (output was already sent).
import "server-only";
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModelV3 } from "@ai-sdk/provider";
import { wrapLanguageModel } from "ai";
import { scriptedModel, scriptedModelEnabled } from "./scripted-model";

type Model = LanguageModelV3;

const PRIMARY_ID = process.env.GENIE_PRIMARY_MODEL || "gemini-flash-latest";
const FALLBACK_ID = process.env.GENIE_FALLBACK_MODEL || "openai/gpt-oss-120b";

const hasGoogle = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const hasGroq = () => !!process.env.GROQ_API_KEY;

export function genieConfigured() {
  return scriptedModelEnabled() || hasGoogle() || hasGroq();
}

/** Model id used for the last call, for the trace. */
export type ModelInfo = { primary: string | null; fallback: string | null };

export function genieModel(onFallback?: (error: unknown) => void): { model: Model; info: ModelInfo } {
  // Tests without an API key (never in production): see scripted-model.ts.
  if (scriptedModelEnabled()) return { model: scriptedModel(), info: { primary: "twiggy/scripted-test-model", fallback: null } };
  const primary = hasGoogle() ? (google(PRIMARY_ID) as Model) : null;
  const fallback = hasGroq() ? (groq(FALLBACK_ID) as Model) : null;
  const info = { primary: primary ? `google/${PRIMARY_ID}` : null, fallback: fallback ? `groq/${FALLBACK_ID}` : null };

  if (!primary && !fallback) throw new Error("No AI model configured: set GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY");
  if (!primary) return { model: fallback!, info };
  if (!fallback) return { model: primary, info };

  const model = wrapLanguageModel({
    model: primary,
    middleware: {
      specificationVersion: "v3",
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream();
        } catch (e) {
          onFallback?.(e);
          return fallback.doStream(params);
        }
      },
      wrapGenerate: async ({ doGenerate, params }) => {
        try {
          return await doGenerate();
        } catch (e) {
          onFallback?.(e);
          return fallback.doGenerate(params);
        }
      },
    },
  });
  return { model, info };
}
