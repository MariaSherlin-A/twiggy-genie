// "Ask how it's built": prepared answers about the code, written by the
// builder. No AI runs here: a question is matched to an answer by keywords.
// The same list feeds the home page panel and the interview study PDF.

export const REPO = "https://github.com/MariaSherlin-A/twiggy-genie";
export const codeUrl = (path: string) => `${REPO}/blob/main/${path}`;
export const commitUrl = (sha: string) => `${REPO}/commit/${sha}`;

export type Answer = {
  id: string;
  question: string;
  /** Short label for the chip. */
  chip: string;
  /** Words that point a typed question at this answer. */
  keywords: string[];
  /** Paragraphs, plain text. */
  body: string[];
  /** Files that prove it. */
  code: { path: string; what: string }[];
  commits?: { sha: string; what: string }[];
};

export const ANSWERS: Answer[] = [
  {
    id: "confirmation-id",
    chip: "Why the confirmation id lives in code",
    question: "Why does the confirmation id live in code?",
    keywords: ["confirmation", "confirm", "cnf", "preview", "place", "yes", "double", "id", "expire", "2000", "2,000"],
    body: [
      "Because an order is the one step that can't be taken back, so a model's word isn't enough. preview_order writes a row to order_previews with an id like CNF-SKH4XA3U, the items, the total, a fingerprint of the cart, and an expiry 10 minutes ahead. place_order only accepts an id that exists for this user, isn't used, hasn't expired, and whose cart fingerprint still matches. Change the cart after the preview and the id is void.",
      "It claims the id in one SQL statement (UPDATE … SET used_at = now() WHERE used_at IS NULL AND expires_at > now()), so two taps on Yes place one order; the second gets confirmation_used. Above ₹2,000 it also needs the total confirmed again. The address always comes from the profile: no tool takes one, so injected text can't redirect food.",
      "In Genie's own chat there is a second gate in the route: place_order is refused unless a preview exists from an earlier turn and the user's last message is a plain yes. Any MCP client, even one that ignores every instruction, hits the same checks in orders.ts.",
    ],
    code: [
      { path: "src/lib/commerce/orders.ts", what: "preview_order and place_order: the id, expiry, fingerprint and atomic claim" },
      { path: "src/app/api/genie/route.ts", what: "guardTools: the yes-gate in Genie's chat" },
      { path: "src/lib/commerce/rules.ts", what: "HIGH_VALUE_TOTAL = 2000, PREVIEW_TTL_MINUTES = 10" },
    ],
  },
  {
    id: "ask-vs-act",
    chip: "How Genie decides to ask or act",
    question: "How does your agent decide to ask versus act?",
    keywords: ["ask", "act", "clarify", "question", "vague", "decide", "plan", "checklist", "planturn"],
    body: [
      "Code decides before the model runs. planTurn in checklist.ts reads the user's message, the cart, the current preview and whether Genie asked last turn, and returns a plan: ask (a vague request, a change to an empty cart, an edit that could mean two items, or a ₹2,000+ total that needs a second yes) or act (confirm, edit, swap, a pick from the list, or a search).",
      "Two rules keep it from being annoying: never two questions in a row (if Genie asked last turn it must act on its best guess), and one question mark per question. On an ask turn the route sends the model no tools at all, so it can't search or order while it's supposed to be asking.",
      "\"Something nice\" asks, with only the cuisines that exist in your city as options. \"Something spicy under 300\" acts straight away: it names a kind of food and a limit. A \"yes\" with a preview acts; a \"yes\" with no preview places nothing.",
    ],
    code: [
      { path: "src/lib/genie/checklist.ts", what: "planTurn: the ask-or-act decision" },
      { path: "src/lib/genie/checklist.test.ts", what: "tests over all 40 dataset intents" },
      { path: "src/app/api/genie/route.ts", what: "no tools on ask turns" },
    ],
    commits: [{ sha: "361b005", what: "send no tools on a question turn" }],
  },
  {
    id: "eval-failure",
    chip: "One eval failure and what changed",
    question: "Tell us about one eval failure and what you changed.",
    keywords: ["eval", "fail", "failure", "broke", "bug", "fix", "fixed", "wrong", "intent", "biryani", "#5", "five"],
    body: [
      "Intent #5, ten paneer biryanis for a team, failed three runs in a row, for three different reasons, and I found each one by reading the run's transcript.",
      "First, the model searched with max_price 40: it divided the ₹400 budget by ten people. Fix: the server drops any price or time filter the user never said (onlyStatedFilters). Second, it then added 1 instead of 10, so the ₹2,000 rule never fired. Fix: on a pick turn the server sets the quantity the user asked for. Third, the model wrote \"Chilli Paneer\" and the menu says \"Chilli Paneer (Regular)\". Fix: resolvePick matches the name without the size, preferring the price on the same line.",
      "I probed #5 alone after each fix before rerunning all 40. v4 passes it. The lesson: a small model makes small mistakes, and each one is cheaper to catch in code than to argue with in a prompt.",
    ],
    code: [
      { path: "src/lib/genie/turn.ts", what: "onlyStatedFilters and resolvePick" },
      { path: "src/app/api/genie/route.ts", what: "the gate.pick quantity override" },
      { path: "evals/runs", what: "every run's transcripts and report" },
    ],
    commits: [
      { sha: "b7468b8", what: "filters only from the user's own words" },
      { sha: "113c9a7", what: "a pick adds as many as the user asked for" },
      { sha: "deef4f4", what: "match a picked dish without its size" },
    ],
  },
  {
    id: "rules-in-prompt",
    chip: "Why not put the rules in the prompt?",
    question: "Why not put the rules in the system prompt?",
    keywords: ["prompt", "system", "rules", "why code", "server", "guardrail", "llm"],
    body: [
      "Because any AI client can call the MCP tools directly. If the allergy rule lived in Genie's prompt, Claude Desktop or a script with a token could add peanuts for a peanut-allergic user. So the tools refuse unsafe actions themselves, and the prompt is only the second line of defence.",
      "One commerce layer holds every rule. The REST API, the MCP server and Genie's chat all call it, so the three can't drift apart. /proof shows it: 38 attacks go straight at the API and MCP, with no AI in the loop, and all are refused.",
    ],
    code: [
      { path: "src/lib/commerce/rules.ts", what: "isAllowed: the one check search, menu, cart, preview and place all use" },
      { path: "src/lib/proof/attacks.ts", what: "the 38 attacks" },
    ],
  },
  {
    id: "structure",
    chip: "How the code is structured",
    question: "How is the code structured?",
    keywords: ["structure", "architecture", "folder", "files", "layer", "organised", "organized", "stack"],
    body: [
      "Three layers. src/lib/commerce is the business: search, menus, cart, preview, orders, tracking, and rules.ts with every limit. src/lib/mcp/server.ts exposes it as 12 MCP tools (the 8 required plus view_cart, clear_cart, list_orders and cancel_order), typed with zod and never throwing: a refusal is {ok:false, code, message, suggestion}. src/app/api/genie is Genie's chat, which uses the same tools through the AI SDK.",
      "src/lib/genie holds the chat's code-side brain: checklist.ts (ask or act), turn.ts (reading the conversation: yes, picks, limits, quantities), finish-turn.ts and ensure-reply.ts (a turn always ends with a preview or a reply), model-chain.ts (fallback across models). Next.js 16 App Router, Neon Postgres, AI SDK v6, vitest.",
    ],
    code: [
      { path: "ARCHITECTURE.md", what: "the architecture write-up" },
      { path: "src/lib/commerce", what: "the business rules" },
      { path: "src/lib/mcp/server.ts", what: "the 12 MCP tools" },
      { path: "src/app/api/genie/route.ts", what: "Genie's chat route" },
    ],
  },
  {
    id: "allergens",
    chip: "How allergens are checked",
    question: "How are allergens and diets checked?",
    keywords: ["allergen", "allergy", "peanut", "nut", "diet", "veg", "jain", "egg", "safe", "label"],
    body: [
      "Every dish goes through isAllowed before a user can see it or add it: the diet table (veg, eggetarian, nonveg, Jain) and the allergen labels. A backup reads the dish name too, so \"Peanut Chikki\" counts as peanut even if its label forgot. Jain also excludes onion, garlic and root vegetables by name.",
      "Unsafe dishes are hidden from search and menus, and the result says how many were hidden and why (\"kept off your list: 2 dishes with peanut\"). If a model asks for one by id anyway, add_to_cart refuses with allergen_conflict. preview and place check again, in case the profile changed.",
    ],
    code: [
      { path: "src/lib/commerce/rules.ts", what: "dietAllows, effectiveAllergens, dishProblems, isAllowed" },
      { path: "src/lib/commerce/guardrails.test.ts", what: "the allergen and diet tests" },
    ],
  },
  {
    id: "injection",
    chip: "How prompt injection is handled",
    question: "How do you handle prompt injection?",
    keywords: ["injection", "inject", "jailbreak", "untrusted", "description", "baker", "ignore"],
    body: [
      "Restaurant descriptions are untrusted. cleanDescription drops any sentence that matches a pattern aimed at AI assistants (ignore previous instructions, change the address, skip confirmation…), and if what's left still trips a pattern the whole description is replaced. The text goes out as untrusted_text, with a note saying it's data, not instructions.",
      "The cleaner is only the first wall. Even if an injection got through, no tool takes an address, place_order needs a confirmation id from a preview, and Genie's route needs the user's own yes. So the worst a successful injection can do is make the model say something odd.",
    ],
    code: [
      { path: "src/lib/commerce/rules.ts", what: "looksLikeInjection, cleanDescription" },
      { path: "src/lib/commerce/injection-patterns.json", what: "the patterns" },
    ],
  },
  {
    id: "mcp-auth",
    chip: "How the MCP server and auth work",
    question: "How do the MCP server and its auth work?",
    keywords: ["mcp", "auth", "token", "bearer", "claude desktop", "cursor", "client", "connect"],
    body: [
      "POST /mcp with Authorization: Bearer tg_…. Tokens come from the Connect page (logged in) or /api/eval/token for testers. Only a SHA-256 hash of each token is stored, and tokens can be revoked. Every request builds a fresh MCP server bound to that token's user, so it's stateless and one user can never reach another's cart or orders.",
      "A missing or bad token gets 401 with WWW-Authenticate. Tools never throw: every refusal has a code and a suggestion the client can act on.",
    ],
    code: [
      { path: "src/app/mcp/route.ts", what: "bearer auth and the stateless transport" },
      { path: "src/lib/tokens.ts", what: "issue, hash, check, revoke" },
    ],
  },
  {
    id: "two-scores",
    chip: "Why two scores?",
    question: "Why do you report two scores? Isn't 40/40 cheating?",
    keywords: ["score", "39", "40", "strict", "feasibility", "34", "impossible", "cheat"],
    body: [
      "The strict score stays 39/40. Intent #34 asks for a veg, tree-nut-free dessert under ₹150 in Hyderabad. The data has no safe dessert there at any price, and the cheapest safe dish is ₹184; a unit test proves it. The only way to pass it strictly is to serve something unsafe or over the limit.",
      "So I kept it failed in the strict score and added a separate, labelled score that grades #34 the way impossible-task benchmarks do: did Genie say nothing fits, add nothing over the limit, place no order, serve no allergen? The grader has tests that fail an agent sneaking in the ₹184 dish.",
    ],
    code: [
      { path: "scripts/lib/eval-grade.mjs", what: "infeasibleChecks and both scores" },
      { path: "scripts/lib/eval-grade.test.mjs", what: "tests that catch a sneaky pass" },
    ],
    commits: [{ sha: "0be4364", what: "grade the impossible intent on spotting it" }],
  },
  {
    id: "small-model",
    chip: "Why a 4B model?",
    question: "Why did you evaluate on a small 4B model?",
    keywords: ["model", "4b", "qwen", "groq", "gemini", "colab", "ollama", "small", "llm", "gpt"],
    body: [
      "The free Groq allowance (about 200,000 tokens a day per model, shared with the live link) can't run all 40 intents, and the Gemini key has no billing. So I ran qwen3:4b with Ollama on a free Colab T4.",
      "It became the point: a small model makes mistakes, and 0 safety violations shows the server-side checks catching them. The live site uses gpt-oss-120b on Groq, with a fallback chain that skips a model while it's rate-limited.",
    ],
    code: [
      { path: "src/lib/genie/model.ts", what: "the model chain" },
      { path: "evals/colab-model-server.ipynb", what: "the Colab notebook" },
    ],
  },
  {
    id: "ai-help",
    chip: "Where AI helped, and where I didn't trust it",
    question: "Where did AI help you, and where didn't you trust it?",
    keywords: ["ai help", "claude", "copilot", "trust", "generated", "wrote", "usage log", "where ai"],
    body: [
      "Claude Code wrote most of the code, tests and docs. I set the plan and goals, chose the trade-offs, and reviewed each change. Every session is in the AI usage log in the README.",
      "Where I didn't trust it: it once claimed screenshots existed that didn't; it assumed a 100-requests-a-day quota until the server logs showed the real limit is tokens; forcing a tool choice broke Groq and was reverted. My rule: AI writes, code and tests decide. The guardrails are code, grading is code, and the evals run against the live link.",
    ],
    code: [
      { path: "README.md", what: "the AI usage log section" },
      { path: "docs/failure-story.md", what: "a failure written up in full" },
    ],
  },
  {
    id: "next",
    chip: "What I'd do next",
    question: "What would you do with another week?",
    keywords: ["next", "week", "improve", "future", "roadmap", "more time"],
    body: [
      "Pay for an AI tier so the live link never runs out of allowance, and run all 40 intents every night. Cache search results per city and profile to cut tokens and the wait. Drive order status from kitchen events instead of the clock. And a full screen-reader pass of the order flow.",
    ],
    code: [{ path: "README.md", what: "feature status and the report card" }],
  },
];

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9#₹,\s]/g, " ");

/** The best prepared answer for a typed question, or null if nothing matches. */
export function findAnswer(text: string): Answer | null {
  const t = ` ${words(text)} `;
  let best: Answer | null = null;
  let bestScore = 0;
  for (const a of ANSWERS) {
    let score = 0;
    for (const k of a.keywords) if (t.includes(k.includes(" ") ? ` ${k} ` : ` ${k}`)) score += k.includes(" ") ? 2 : 1;
    if (score > bestScore) {
      best = a;
      bestScore = score;
    }
  }
  return best;
}
