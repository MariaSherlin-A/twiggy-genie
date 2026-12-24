# Architecture

_Draft. Filled in as each goal lands._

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

## Commerce layer

[`src/lib/commerce/`](src/lib/commerce/) is the single place for business rules. The REST routes call it now, and the MCP tools (M3) and Genie (M4) will call the same functions, so the guardrails can't drift apart.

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
- **Tools are thin:** each one calls a `src/lib/commerce` function. A `CommerceError` becomes `isError: true` with `{ error, code }`, and other errors are logged and returned as a generic message.
- **Two lines of defence:** the server's `instructions` and the tool descriptions tell the model the rules, and the commerce layer enforces them whatever the model does.

## Genie

`POST /api/genie` ([`src/app/api/genie/route.ts`](src/app/api/genie/route.ts)) streams an AI SDK UI message stream.

1. It authenticates the session cookie (or a bearer token).
2. It builds the user's MCP server and links an AI SDK MCP client to it with `InMemoryTransport`, so the tools are the exact `/mcp` tools.
3. It wraps the tools with a per-turn guard: `place_order` is refused after a `preview_order` in the same turn.
4. It runs `streamText` (at most 10 steps) with the system prompt from [`src/lib/genie/prompt.ts`](src/lib/genie/prompt.ts), which holds the profile, the local time and the same rules as the MCP instructions.
5. Models come from [`src/lib/genie/model.ts`](src/lib/genie/model.ts): Gemini, with Groq as a fallback middleware that retries a call which fails before streaming starts.

The page ([`src/app/genie/chat.tsx`](src/app/genie/chat.tsx)) uses `useChat`. It renders MCP calls (`dynamic-tool` parts) as a trace and refreshes the cart panel after cart and order tools. It polls the latest order every 15 s while it is in progress.

## Auth

- **Web users:** an email and a scrypt-hashed password. Logging in sets a signed JWT (HS256, `JWT_SECRET`) in an HttpOnly, SameSite=Lax cookie that holds only the user id ([`src/lib/session.ts`](src/lib/session.ts)).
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
- **`users`** holds diet, allergens and the one delivery address. Eval-token users have no email or password.
- **`api_tokens`** stores only a SHA-256 hash of each MCP bearer token.
- **`cart_items`**: one cart per user. The one-restaurant rule is enforced in code.
- **`order_previews`**: `preview_order` freezes the items, total and ETA, and returns the row id as the confirmation id. `place_order` accepts only an unused, unexpired preview that belongs to the same user. This is the confirmation guardrail.
- **`orders`** and **`order_items`**: prices and names are copied at order time. The address is copied from the profile. Status is computed from `placed_at` and `eta_minutes`.

