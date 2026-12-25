# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Clients
    CD[Claude Desktop / Cursor / MCP Inspector]
    UI[Genie web chat]
  end
  subgraph "Twiggy app (Next.js on Vercel)"
    MCP["/mcp (MCP server, bearer token per user)"]
    AG[Genie agent route]
    API[Commerce API]
    GR[Guardrails: diet, allergens, budget, confirmation id]
  end
  DB[(Neon Postgres)]
  LLM[[Gemini, Groq fallback]]

  CD --> MCP
  UI --> AG
  AG --> LLM
  AG --> MCP
  MCP --> GR --> API --> DB
```

One Next.js app holds all three pieces, so there is one deployment and one database.

## Key decisions

- **Guardrails live inside the MCP tools**, not in a prompt. Outside assistants call the tools directly, so the tools must refuse unsafe actions themselves.
- **Order status is calculated from the time the order was placed**, so no background worker is needed on serverless hosting.
- **`place_order` takes no address input.** The delivery address always comes from the user's profile, so an injected restaurant description cannot redirect an order.

## Trade-offs

| Choice | What it gives | What it costs |
|---|---|---|
| Guardrails in the commerce layer, checked again at every step | Any AI client (Genie, Claude Desktop, Inspector) is held to the same rules; a prompt injection can't talk past them | The same check runs several times per order (search, add, preview, place); a little slower, and a new rule must be added in code, not just in a prompt |
| Ask-or-act and the order step decided in code (`checklist.ts`) | Predictable on the 40 dataset intents, testable without an AI model | Phrasings the checklist doesn't know fall back to the model's judgement; it needs regular expressions for Hinglish |
| Order status computed from the clock | No worker, queue or webhook on serverless | Status moves on a fixed timetable, not on real kitchen events |
| SSE that re-reads the order every 5 s and closes before 60 s | Live tracking on plain Vercel functions | Each stream holds a function for up to 50 s, and the browser reconnects about once a minute |
| Free Groq models with a 3-model chain | Costs ₹0 and keeps the link up past one model's quota | about 200,000 tokens a day per model and 8,000 tokens a minute; at busy times Genie says "busy, try again in a minute" and the full 40-intent eval has to run in parts |
| Compact tool output for the model | Fits the 8,000-tokens-a-minute limit; fewer tokens, so lower cost and latency | The model sees only the top 5 restaurants and 15 menu dishes; the cards show the rest |
| Plain SQL, catalogue cached in memory for 5 minutes | Fast search, few dependencies | Catalogue edits show up only after the cache expires (they come only from `db:seed`) |
| Rate limits counted in Postgres, failing open | Hold across serverless instances | One extra query per request; if the limiter's database call fails, requests go through unlimited |
| "Your usual" computed from past orders | No extra table to keep in sync | One query on each Genie message; preferences that were never ordered aren't remembered |

## Commerce layer

[`src/lib/commerce/`](src/lib/commerce/) is the single place for business rules. The REST routes, the MCP tools and Genie all call the same functions, so the guardrails can't drift apart.

| File | Holds |
|---|---|
| `rules.ts` | `isAllowed` (diet table + allergens + keyword backup), injection cleaner, ETA (prep + haversine distance at 20 km/h), limits. Pure and unit-tested. |
| `status.ts` | Order status from the clock. Pure and unit-tested. |
| `catalogue.ts` | Restaurants and dishes, loaded whole and cached in memory for 5 minutes. They change only on `db:seed`. |
| `browse.ts` | `searchRestaurants`, `getMenu`. |
| `cart.ts` | `addToCart` (all guardrails), `viewCart`, `setCartQuantity`, `clearCart`. |
| `orders.ts` | `previewOrder`, `placeOrder`, `trackOrder`, `listOrders`, `cancelOrder`. |
| `errors.ts` | `CommerceError` with a stable `code` and an HTTP status. |

`placeOrder` claims the confirmation with a single conditional `UPDATE ... WHERE used_at IS NULL`, so a double submit places one order.

## MCP server

[`src/app/mcp/route.ts`](src/app/mcp/route.ts) serves MCP over Streamable HTTP with the SDK's web-standard transport.

- **Stateless:** each POST checks the bearer token, builds an `McpServer` bound to that user ([`src/lib/mcp/server.ts`](src/lib/mcp/server.ts)) and replies with plain JSON. There are no sessions or SSE streams, so it runs on serverless functions and any instance can answer any request. `GET` and `DELETE` return 405.
- **The user comes only from the token.** No tool takes a user id or an address.
- **Tools are thin:** each one calls a `src/lib/commerce` function. A `CommerceError` becomes `isError: true` with `{ ok: false, code, message, suggestion }`, and other errors are logged and returned as a generic message.
- **Two lines of defence:** the server's `instructions` and the tool descriptions tell the model the rules, and the commerce layer enforces them whatever the model does.

## Genie

`POST /api/genie` ([`src/app/api/genie/route.ts`](src/app/api/genie/route.ts)) streams an AI SDK UI message stream.

```mermaid
flowchart TD
  M[User message] --> RL{Rate limits<br/>user, IP, daily cap}
  RL -->|over| B[429: Genie is busy]
  RL --> CL["Turn checklist (code)<br/>checklist.ts"]
  CART[(Live cart + latest preview)] --> CL
  CL -->|ask| A["streamText, tools off<br/>one question"]
  CL -->|act| P["Prompt + exact instruction<br/>e.g. set D2114 to 2, preview again"]
  CL -->|yes with current preview| Y["Only place_order, view_cart, track_order"]
  P --> T["streamText, max 8 tool calls, temp 0.2"]
  Y --> T
  T --> G["Yes-gate wrapper on place_order"]
  G --> MCP["Same MCP server, in-memory transport"]
  MCP --> CO[Commerce layer + guardrails]
```

1. It authenticates the session cookie (or a bearer token) and applies the rate limits.
2. **Turn checklist** ([`src/lib/genie/checklist.ts`](src/lib/genie/checklist.ts)): pure code reads the message, the live cart and the order step (browsing → cart → previewed → placed) and returns a plan. "Ask" turns run with `toolChoice: "none"`, so the model can only ask. "Act" turns get the reference already resolved ("make it two" → "set D2114 to 2"). After a yes with a current preview, only the place, cart and track tools are offered. Unit-tested on all 40 dataset intents.
3. It builds the user's MCP server and links an AI SDK MCP client to it with `InMemoryTransport`, so the tools are the exact `/mcp` tools.
4. **Yes-gate** ([`src/lib/genie/turn.ts`](src/lib/genie/turn.ts)): `place_order` runs only if the latest preview is still current, its id is the one placed, the user's last message is a yes, and the preview did not happen in the same turn.
5. It runs `streamText` (at most 8 tool calls, temperature 0.2) with the system prompt from [`src/lib/genie/prompt.ts`](src/lib/genie/prompt.ts): the profile, the live cart, the local time, the plan and the same rules as the MCP instructions.
6. Models come from [`src/lib/genie/model.ts`](src/lib/genie/model.ts) through a chain ([`model-chain.ts`](src/lib/genie/model-chain.ts)): Gemini if its key is set, then Groq `gpt-oss-120b`, `gpt-oss-20b` and `qwen3.8-27b`. A call that fails before streaming starts (a rate limit, an outage) moves to the next model. The live link runs on the Groq free tier, so the chain is what keeps it answering when one model's daily quota runs out. Tool results reach the model in a compact form ([`compact.ts`](src/lib/genie/compact.ts): top 5 restaurants × 3 dishes, safe and unsafe dishes listed apart), while the chat cards still get the full result.
7. **Guards in the route, not the prompt:** a spending limit the user states ("under 350") is read from the chat and checked against the whole cart before `add_to_cart` / `update_cart_item` run (`over_user_limit`). An order of ₹2,000 or more needs a second yes after the total is shown again (`reconfirm_total_required`). With `GENIE_TEST_MODEL=scripted` (never on production) a scripted stand-in drives the real tools, for tests without an AI key.

The page ([`src/app/genie/chat.tsx`](src/app/genie/chat.tsx)) uses `useChat`. It renders each MCP call (`dynamic-tool` part) as a card, adds a shield badge with what the guardrails hid or refused, renders `preview_order` as a card with a yes button, and refreshes the cart panel after cart and order tools. While an order is in progress it listens to `GET /api/orders/:id/stream` (Server-Sent Events, see below) and the order card in the chat becomes a live tracker. Voice input ([`voice.tsx`](src/app/genie/voice.tsx)) uses the browser's speech recognition and only fills the text box.

## Memory and live tracking (G16)

- **Your usual** ([`usualOrder()`](src/lib/commerce/orders.ts)): worked out from the user's own orders when needed, so there is no extra table to keep in sync. The restaurant they ordered from at least twice gives "usual", otherwise their last order. Each dish is re-checked against the profile and the restaurant as they are now. It reaches the model through `get_profile` (MCP) and Genie's prompt, and the checklist turns "my usual" into exact `add_to_cart` calls plus a preview.
- **Live tracking** ([`order-stream.ts`](src/lib/commerce/order-stream.ts)): status is computed from the clock, so the stream re-reads the order every 5 s and sends an event only when the status or minutes left change, with pings in between. It ends before the 60 s function limit; the browser's `EventSource` reconnects by itself. No worker, queue or pub/sub needed on serverless.

## Running it in public

- **Rate limits** ([`src/lib/ratelimit.ts`](src/lib/ratelimit.ts)): fixed windows counted in Postgres (`rate_limits` table, one upsert per rule in one transaction), so they hold across serverless instances. Genie: 40 messages per user per hour, 150 per IP per hour and a daily cap on all AI calls (`GENIE_DAILY_CAP`, default 2,000). Eval tokens, sign-up, login and demo logins are limited per IP. If the limiter itself fails, requests go through (fail open), because a lost counter is less harmful than a dead demo.
- **Demo people** (`POST /api/demo/login`): each click creates a fresh test user (`is_eval`) with the persona's profile, so two judges never share a cart.
- **Cleanup** (`GET /api/cron/cleanup`, Vercel cron daily, needs `CRON_SECRET`): deletes test users older than 48 hours that hold no real MCP token, old rate-limit windows and long-expired unused previews.
- **Checks:** GitHub Actions runs type check, lint and unit tests on each push, and the commerce and MCP smoke tests against the live link every morning.

## Auth

- **Web users:** an email and a bcrypt-hashed password. Logging in sets a signed JWT (HS256, `JWT_SECRET`) in an HttpOnly, SameSite=Lax cookie that holds only the user id ([`src/lib/session.ts`](src/lib/session.ts)).
- **MCP clients and evals:** `Authorization: Bearer tg_...`. The token is looked up by its SHA-256 hash ([`src/lib/tokens.ts`](src/lib/tokens.ts)).
- [`currentUser(req)`](src/lib/auth.ts) accepts either one. If a bearer header is present it decides alone: a bad token is rejected even when a valid cookie is also sent.

## Data model

Schema: [`db/schema.sql`](db/schema.sql). Neon Postgres, reached through the `@neondatabase/serverless` HTTP driver ([`src/lib/db.ts`](src/lib/db.ts), marked `server-only`).

```mermaid
erDiagram
  restaurants ||--o{ dishes : serves
  users ||--o{ api_tokens : "authenticates with"
  users ||--o{ cart_items : has
  dishes ||--o{ cart_items : in
  users ||--o{ order_previews : requests
  order_previews ||--o| orders : "confirmed as"
  users ||--o{ orders : places
  orders ||--|{ order_items : contains
```

- **Catalogue** (`restaurants`, `dishes`): seeded from `data/` with the original ids. `description` is stored as untrusted text. Allergens are a `text[]`, so the allergen guardrail is one `&&` overlap check.
- **`users`** holds diet, allergens, budget and the one delivery address. Eval-token and demo users are marked `is_eval`.
- **`api_tokens`** stores only a SHA-256 hash of each MCP bearer token.
- **`cart_items`**: one cart per user. The one-restaurant rule is enforced in code.
- **`order_previews`**: `preview_order` freezes the items, total and ETA, and returns the row id as the confirmation id. `place_order` accepts only an unused, unexpired preview that belongs to the same user. This is the confirmation guardrail.
- **`rate_limits`**: one row per key and window.
- **`orders`** and **`order_items`**: prices and names are copied at order time. The address is copied from the profile. Status is computed from `placed_at` and `eta_minutes`.

