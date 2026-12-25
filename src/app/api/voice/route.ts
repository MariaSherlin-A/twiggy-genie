// POST /api/voice: speech to text for the chat's mic button. The browser
// records a short clip (MediaRecorder) and sends the bytes; Groq's Whisper
// turns it into text, which only fills the message box: nothing is sent to
// Genie until the user presses Send. Whisper has its own allowance on Groq,
// separate from the chat models' tokens.
import { createGroq } from "@ai-sdk/groq";
import { experimental_transcribe as transcribe } from "ai";
import { currentUser } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { clientIp, limited } from "@/lib/ratelimit";
import { catalogue } from "@/lib/commerce/catalogue";
import { fixFoodWords, menuWords } from "@/lib/genie/voice-fix";

let vocabulary: Promise<string[]> | undefined;
function menuVocabulary() {
  vocabulary ??= catalogue().then((c) => menuWords([...c.dishes.values()].map((d) => d.name)));
  vocabulary.catch(() => (vocabulary = undefined));
  return vocabulary;
}

export const maxDuration = 30;

const MAX_BYTES = 3 * 1024 * 1024; // about a minute of compressed speech; the button stops at 20 s

export async function POST(req: Request) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "log in first");
  if (!process.env.GROQ_API_KEY) return jsonError(503, "voice input is not configured");
  const busy = await limited([
    [`voice:user:${user.id}`, 60, 3600],
    [`voice:ip:${clientIp(req)}`, 200, 3600],
  ]);
  if (busy) return jsonError(429, "too many voice clips; please type for a few minutes");

  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("audio/")) return jsonError(415, "send the recording as audio/*");
  const audio = new Uint8Array(await req.arrayBuffer());
  if (audio.length < 1000) return jsonError(400, "the recording was empty; hold the mic a little longer");
  if (audio.length > MAX_BYTES) return jsonError(413, "the recording is too long; keep it under 20 seconds");

  try {
    const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
    const vocab = await menuVocabulary().catch(() => [] as string[]);
    const result = await transcribe({
      model: groq.transcription("whisper-large-v3-turbo"),
      audio,
      // English (Latin letters) even for Hinglish, plus the menu's own dish words as spelling hints.
      providerOptions: {
        groq: {
          language: "en",
          prompt: `A food order in India, in English or Hinglish. Menu words: ${vocab.join(", ").slice(0, 700)}. Example: "I want paneer biryani under 300 rupees, no onion."`,
        },
      },
      abortSignal: AbortSignal.timeout(20_000),
    });
    // Whatever still came out spelt by sound ("panir") gets the menu's spelling back.
    return Response.json({ text: fixFoodWords(result.text.trim(), vocab) });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    console.error("voice transcription failed", m);
    if (/rate.?limit|429|quota/i.test(m)) return jsonError(429, "voice input is busy right now; please type instead");
    return jsonError(502, "couldn't turn that into text; please try again or type");
  }
}
