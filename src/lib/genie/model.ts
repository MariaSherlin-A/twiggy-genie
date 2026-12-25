// Genie's language models, tried in order: Gemini (if its key is set), then
// Groq gpt-oss-120b, gpt-oss-20b and qwen3.8-27b. On Groq's free plan each
// model has its own daily token allowance, so the chain triples capacity.
// GENIE_GROQ_MODELS (comma-separated) overrides the Groq list.
// GENIE_EXTRA_BASE_URL + GENIE_EXTRA_MODELS put models from any other
// OpenAI-compatible server (a local Ollama, another free host) first in line;
// GENIE_EXTRA_API_KEY is sent if that server needs one.
// If a model fails to start a response (rate limit, outage, bad key), the same
// call goes to the next one. Errors after streaming has begun are not retried
// (output was already sent).
import "server-only";
import { google } from "@ai-sdk/google";
import { createGroq, groq } from "@ai-sdk/groq";
import { scriptedModel, scriptedModelEnabled } from "./scripted-model";
import { chainModels, type NamedModel } from "./model-chain";

const GOOGLE_ID = process.env.GENIE_PRIMARY_MODEL || "gemini-flash-latest";
const GROQ_IDS = (process.env.GENIE_GROQ_MODELS || "openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const EXTRA_URL = process.env.GENIE_EXTRA_BASE_URL?.trim();
const EXTRA_IDS = (process.env.GENIE_EXTRA_MODELS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const hasExtra = () => !!EXTRA_URL && EXTRA_IDS.length > 0;

const hasGoogle = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const hasGroq = () => !!process.env.GROQ_API_KEY;

export function genieConfigured() {
  return scriptedModelEnabled() || hasExtra() || hasGoogle() || hasGroq();
}

/**
 * The model chain for one request. `served()` names the model that actually
 * answered the last call, for the trace and the eval report.
 */
export function genieModel(onFallback?: (error: unknown, next: string) => void) {
  // Tests without an API key (never in production): see scripted-model.ts.
  if (scriptedModelEnabled()) {
    const id = "twiggy/scripted-test-model";
    return { model: scriptedModel(), served: () => id, ids: [id] };
  }
  const models: NamedModel[] = [];
  if (hasExtra()) {
    // Groq's API is OpenAI-compatible, so its provider talks to any such server.
    const extra = createGroq({ baseURL: EXTRA_URL, apiKey: process.env.GENIE_EXTRA_API_KEY || "none" });
    for (const id of new Set(EXTRA_IDS)) models.push({ id: `extra/${id}`, model: extra(id) });
  }
  if (hasGoogle()) models.push({ id: `google/${GOOGLE_ID}`, model: google(GOOGLE_ID) });
  if (hasGroq()) for (const id of new Set(GROQ_IDS)) models.push({ id: `groq/${id}`, model: groq(id) });
  if (models.length === 0) throw new Error("No AI model configured: set GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY");
  return { ...chainModels(models, onFallback), ids: models.map((m) => m.id) };
}
