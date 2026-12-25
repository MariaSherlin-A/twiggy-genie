// Genie's language models, tried in order: Gemini (if its key is set), then
// Groq gpt-oss-120b, then Groq gpt-oss-20b. On Groq's free plan each model has
// its own daily quota, so the second Groq model roughly doubles capacity.
// If a model fails to start a response (rate limit, outage, bad key), the same
// call goes to the next one. Errors after streaming has begun are not retried
// (output was already sent).
import "server-only";
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { scriptedModel, scriptedModelEnabled } from "./scripted-model";
import { chainModels, type NamedModel } from "./model-chain";

const GOOGLE_ID = process.env.GENIE_PRIMARY_MODEL || "gemini-flash-latest";
const GROQ_ID = process.env.GENIE_FALLBACK_MODEL || "openai/gpt-oss-120b";
const GROQ_BACKUP_ID = process.env.GENIE_BACKUP_MODEL || "openai/gpt-oss-20b";

const hasGoogle = () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const hasGroq = () => !!process.env.GROQ_API_KEY;

export function genieConfigured() {
  return scriptedModelEnabled() || hasGoogle() || hasGroq();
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
  if (hasGoogle()) models.push({ id: `google/${GOOGLE_ID}`, model: google(GOOGLE_ID) });
  if (hasGroq()) {
    models.push({ id: `groq/${GROQ_ID}`, model: groq(GROQ_ID) });
    if (GROQ_BACKUP_ID && GROQ_BACKUP_ID !== GROQ_ID) models.push({ id: `groq/${GROQ_BACKUP_ID}`, model: groq(GROQ_BACKUP_ID) });
  }
  if (models.length === 0) throw new Error("No AI model configured: set GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY");
  return { ...chainModels(models, onFallback), ids: models.map((m) => m.id) };
}
