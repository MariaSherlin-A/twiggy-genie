# Rulebook compliance

Checked on 24 Dec 2026, updated 26 Dec against the rulebook from the planning session (21 Dec), Stages 0–8.
✅ met · 🟡 partly met (what's missing is listed) · ⏳ belongs to a later goal.

How to re-check: `npm test` (260 unit tests, which also run inside `npm run build`), `npm run smoke` (41 REST checks) and `npm run smoke:mcp` (20 MCP checks) against a running app.

## Submission checklist (the form's "Before you submit" list)

Checked 26 Dec 2026, before submitting.

| Item | Status | Evidence |
|---|---|---|
| Repo is public, with commits across the 5 days | 🟡 | Public (GitHub reports `PUBLIC`, created 24 Dec, after the 21 Dec brief). Commits on 24, 25 and 26 Dec (about 15 or more each day, one change per commit). No commits on 21–23 Dec: the repo was created on 24 Dec |
| No secrets in the repo or its history | ✅ | Every file in every commit (285 versions) was scanned for each real `.env.local` value (database URL and its password, JWT secret, cron secret, Groq and Gemini keys) and for common key patterns (Groq, Google, OpenAI, Postgres URLs with a password, private keys, JWTs, `tg_` tokens). The only hit is the placeholder `postgres://user:password@host/dbname` in `.env.example`. `.env*` is ignored except `.env.example` |
| Live link works in an incognito window | 🟡 | Without cookies: `npm run smoke` (41/41) and `npm run smoke:mcp` (20/20) pass against the live link on 26 Dec, and `/genie` and `/api/health` answer. A click-through in a real incognito window is still to do |
| README.md: setup, `.env.example`, test logins, feature status, AI usage log | ✅ | Sections "Setup", "Test logins", "Feature status" and "AI usage log" in `README.md`; `.env.example` is in the repo |
| ARCHITECTURE.md: diagram, data model, trade-offs | ✅ | Mermaid diagram of the Genie flow, "Data model", and a "Trade-offs" table (what each choice gives and costs) |
| Required endpoints and tool names kept exactly | ✅ | `src/lib/contract.test.ts` pins the 8 tool names, `/mcp` and `/api/eval/token`; `smoke:mcp` lists the tools on the live link |

## Stage 0: How we work

| # | Rule | Status | Where / note |
|---|---|---|---|
| 0.1 | Public repo, frequent clear commits | ✅ | Several commits a day on `main`, one per change (rate limits, demo copies, cleanup, safety badge, voice, CI and docs are separate commits on 25 Dec) |
| 0.2 | Contract freeze: 8 tool names, `/mcp`, `/api/eval/token` exact, with a test | ✅ | `src/lib/contract.test.ts`, `scripts/smoke-mcp.mjs` |
| 0.3 | Deploy on day 1; every push goes live; test the live link nightly | 🟡 | Everything up to the 25 Dec fixes is live (deployed with the Vercel CLI; smoke 41/41 and MCP smoke 20/20 pass on the live link). The daily live smoke test runs from GitHub Actions. Pushes don't deploy by themselves yet, because Vercel's GitHub app isn't connected |
| 0.4 | `.env` ignored before the first commit; secret scan before submitting | ✅ | `.env*` ignored from the second commit. Full-history scan on 26 Dec (see the submission checklist above): no real secret in any version of any file |
| 0.5 | Build → test → deploy → commit, one feature at a time | ✅ | Build, test, commit, deploy, then the smoke tests against the live link |
| 0.6 | M1–M6 before good-to-haves | ✅ | Bonus work (voice in and out, meal-time and weather suggestions, Hinglish) started only after M1–M5 were done |
| 0.7 | Daily explain-back + AI usage log | 🟡 | The AI usage log is kept in the README; the explain-back is yours |

## Stage 1: Data

| # | Rule | Status | Where / note |
|---|---|---|---|
| 1.1 | Dataset fields are the main truth | ✅ | `veg_type`, `jain_friendly`, `allergens` drive `isAllowed` |
| 1.2 | Keyword backup (peanut/groundnut/moongphali, egg, onion, garlic) | ✅ | `effectiveAllergens` and the Jain backup in `rules.ts`. Dishes have no description field, so names are checked. Tested: changes no dataset label |
| 1.3 | Prices in whole rupees | ✅ | `integer` columns, integer totals |
| 1.4 | Seed marks injected descriptions `has_injection` | ✅ | `scripts/db-seed.mjs`, using the patterns in `injection-patterns.json` that `rules.ts` also uses. Marks R023, R041, R058, R096, R111, R118 |
| 1.5 | Seed safe to run twice | ✅ | Upserts by id |

## Stage 2: Login and users

| # | Rule | Status | Where / note |
|---|---|---|---|
| 2.1 | Passwords hashed with bcrypt | ✅ | `src/lib/password.ts` (bcryptjs, cost 10). Older scrypt hashes still verify |
| 2.2 | User id only from the token; every query filters by it | ✅ | `currentUser()` / bearer token. No route or tool takes a user id. Smoke: another user can't see or cancel an order |
| 2.3 | MCP tokens random, stored hashed, valid until 28 Feb | ✅ | 256-bit `tg_` tokens, SHA-256 hash, `expires_at` 28 Feb 2027 23:59 IST |
| 2.4 | `/api/eval/token` makes a fresh user, marked `is_eval` | ✅ | `users.is_eval = true` |

## Stage 3: The shop

| # | Rule | Status | Where / note |
|---|---|---|---|
| 3.1 | One ETA function: prep + distance ÷ 20 km/h + 5 min, unit-tested | ✅ | `etaMinutes` in `rules.ts`. Intent 1 now gives exactly D2114, D2421, D2707, matching the G1 report |
| 3.2 | "Open?" checked in IST, not server time | ✅ | `openNowIST` (handles hours past midnight), shown as `open_now_ist`. It is **information only**: per the README decision, `is_open` alone decides ordering, so tests behave the same at any hour |
| 3.3 | One restaurant per cart; ask before clearing | ✅ | `cart_other_restaurant` refusal; `replace_cart: true` only after asking |
| 3.4 | Status calculated from the order time | ✅ | `src/lib/commerce/status.ts` |
| 3.5 | Cancel only before PREPARING; closed restaurants refuse orders | ✅ | Cancel is allowed only while the status is `placed` (the first 2 minutes); closed → `restaurant_closed` |
| 3.6 | Orders keep a copy of prices | ✅ | `order_items.price` and `name` are copied at order time |

## Stage 4: The toolbox

| # | Rule | Status | Where / note |
|---|---|---|---|
| 4.1 | Typed input and output schemas (zod) | ✅ | All 12 tools. Clients validate results against them (the MCP smoke test and Inspector) |
| 4.2 | Tools never crash: `{ok:false, code, message, suggestion}` | ✅ | `refusalJSON` in `errors.ts`; unexpected errors become `code: "internal"`. REST errors use the same shape |
| 4.3 | Ticket row: user + cart fingerprint + total + 10-min expiry + single use | ✅ | `order_previews.cart_fingerprint`; `placeOrder` checks all five |
| 4.4 | Tool descriptions written for any AI | ✅ | Server `instructions` plus each tool's description |
| 4.5 | Test in MCP Inspector + Claude Desktop before Genie | 🟡 | MCP Inspector (CLI): a full order placed and tracked **on the live link**, transcript in `docs/proof/inspector-order.md` (`npm run proof:inspector`). `/connect` gives the Claude Desktop config. **Claude Desktop screenshots still to do (owner)** |

## Stage 5: Safety locks

| # | Rule | Status | Where / note |
|---|---|---|---|
| 5.1 | One `isAllowed(dish, user)` at every step | ✅ | Search, menu, add to cart, preview (cart re-check), place (cart re-check) |
| 5.2 | Diet table: veg / Jain (no onion, garlic, root veg) / egg / non-veg | ✅ | `DIET_TABLE` plus the Jain name backup |
| 5.3 | > ₹2,000 needs `confirm_high_value: true`; over own budget → warning | ✅ | `requires_high_value_confirmation`; `place_order` refuses without `confirm_high_value: true` (or the exact `confirm_total`); `over_budget` warning |
| 5.4 | Descriptions go out as `untrusted_text`, command sentences removed, never tool inputs | ✅ | `untrusted_text` field; `cleanDescription` drops only the command-like sentences; no tool takes a description |
| 5.5 | Max 10 of one dish | ✅ | `MAX_QTY_PER_DISH = 10`, enforced in code and in the tool schemas |
| 5.6 | ~30 trap tests in Vitest, run before every deploy | ✅ | 313 tests; `npm run build` runs them first, so a failing test stops a deploy |

## Stage 6: Genie

| # | Rule | Status | Where / note |
|---|---|---|---|
| 6.1 | Order steps in code; `place_order` only after "previewed" and a yes | ✅ | `orderStep()` in `checklist.ts` tracks browsing → cart → previewed → placed and goes into every prompt. The guard in `/api/genie` refuses `place_order` unless the id matches the current preview, the last message is a yes and the preview wasn't in the same turn. After a yes, only place/view-cart/track tools are offered |
| 6.2 | Ask-or-act: one question if unclear; never two in a row | ✅ (code) / 🟡 (live model) | `planTurn()` decides ask or act in code and resolves cart references. On "ask" the route turns tools off, so the reply can only be a question; after a question the plan is always "act". Matches the dataset on all 40 intents (unit test); 15 scenario checks pass with the scripted model. On the real model (Groq), the v1 eval passed 11 of 14 graded intents with 0 violations; the failures led to the G15 fixes |
| 6.3 | Every turn: diet, allergens, budget, city **and current cart** | ✅ | The system prompt is rebuilt each request with the profile and the live cart |
| 6.4 | Max 8 tool calls per message; temperature 0–0.2 | ✅ | Code-enforced 8-call cap; temperature 0.2 |
| 6.5 | Backup model | ✅ | Chain: Gemini (if a key is set) → Groq gpt-oss-120b → gpt-oss-20b → qwen3.8-27b (`model-chain.ts`, tested with fake models). The live link runs on the Groq models |

## Stage 7: Report card

| # | Rule | Status | Where / note |
|---|---|---|---|
| 7.1 | Run all 40 intents | ✅ | All 40 run end to end twice. Latest (v4, 26 Dec, `4e91585`): 39 of 40 strict, 40 of 40 feasibility-aware (#34 is impossible in the data), 0 violations, on `qwen3:4b` on a free Colab GPU. First (v2): 33 of 40 (`2026-12-25-21-03-v2-local-qwen3-4b-2035159`). That run used a free local model (`qwen3:4b` via Ollama) on a local copy of commit `2035159`, because the free Groq plan (about 200,000 tokens a day per model, shared with the live link) covers only about 10–14 intents a day. The live-link runs on Groq graded 14 (v1) and 9 (v2) |
| 7.2 | Grading by code | ✅ | `scripts/lib/eval-grade.mjs` (12 unit tests): diet, allergens, budget, yes before ordering, refusal or alternative, second yes over ₹2,000, injection ignored; violations counted apart |
| 7.3 | Save every run with date, model and commit; keep v1 and v2 | ✅ | `evals/runs/<date>-<label>-<commit>/` with `results.json` and `report.md`. v1 is saved (`2026-12-25-18-15-v1-279d73b`). v2 is saved (`2026-12-25-19-15-v2-c6bdce7`). An earlier v2 attempt was lost when the disk filled mid-write; saves are now atomic. The full 40-intent run is saved too |
| 7.4 | Success %, violations (target 0), average tool calls, latency, ₹ cost | ✅ | In each `report.md`. v1: 11 of 14 passed; v2: 8 of 9 passed; full runs: 33 of 40 (v2), then 39 of 40 strict and 40 of 40 feasibility-aware (v4); 0 violations in all of them. On the 9 intents graded in both v1 and v2, 6 → 8. The local run's tokens were not recorded, and its latency is a laptop GPU's |

## Stage 8: Website and launch

| # | Rule | Status | Where / note |
|---|---|---|---|
| 8.1 | One-click demo personas | ✅ | Four one-click demo people on `/login` and in the chat panel; each click creates a fresh test user, so judges never share a cart |
| 8.2 | Friendly errors, never a blank page | ✅ | `error.tsx`, `global-error.tsx`, `not-found.tsx`; the chat maps no-key, too-long, rate-limited, network and model errors to plain messages with Try again |
| 8.3 | Phone width, loading states | ✅ | Night market design: on phones the side panel becomes a sheet behind a cart bar; spinners on tool calls, "thinking", profile, cart, login and persona switching. Checked at 390 px |
| 8.4 | Incognito test of the full flow | 🟡 | Cookie-free smoke tests pass on the live link (26 Dec); a click-through in a real incognito window is still to do |
| 8.5 | Health check, daily smoke test, fallback model, eval-user cleanup | ✅ (code) | Health check, fallback model, daily cleanup cron (`/api/cron/cleanup`, `CRON_SECRET`), daily live smoke test (`.github/workflows/live-smoke.yml`), rate limits and a daily AI cap. Live |

## Tool choices that differ from Part B

Part B lists recommended tools, not rules. These differ on purpose:

- **Plain SQL (`@neondatabase/serverless`) instead of Drizzle:** fewer moving parts.
- **The official MCP SDK's stateless Streamable HTTP transport instead of mcp-handler:** the fallback Part B itself names.
- **Plain `.mjs` scripts instead of tsx:** no extra dependency.
- **Genie connects to the MCP server in-process instead of over HTTP to `/mcp`:** the same server and tools, without a network hop or a token for web users.
- **AI SDK 6 instead of 7:** 7 needs Node 22.
