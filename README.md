# Twiggy Genie

Order food from any MCP-capable AI assistant, or from Twiggy's own chat, safely.

Built solo for India AI Open 2026, Round 2 (AI Engineer · Build).

**Live:** https://twiggy-genie-five-indol.vercel.app · Health: [/api/health](https://twiggy-genie-five-indol.vercel.app/api/health)

## The three pieces

1. **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator, seeded from the official dataset in [`data/`](data/).
2. **Twiggy MCP server**: remote MCP (Streamable HTTP) at `/mcp`, with a bearer token per user and the tools `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
3. **Genie**: a streaming chat agent that uses the same MCP tools, with a visible tool-call trace and a live cart panel.

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and profile | Done (API) |
| M2 Commerce API | Done (REST) |
| M3 MCP server | Done |
| M4 Genie agent | Built (needs an AI key to run live) |
| M5 Guardrails in code | Done in the commerce layer; MCP tools will reuse it |
| M6 Evals | Planned |
| G1 Streaming + tool trace | Built (functional UI; design in G11/G12) |
| G2 Preference memory | Planned |
| G3 Live order tracking | Planned |
| Bonus: Hinglish, voice, time/weather suggestions | Planned |

## Setup

```bash
git clone <this repo>
cd twiggy-genie
npm install
cp .env.example .env.local   # fill in the values
npm run db:migrate           # create tables (safe to re-run)
npm run db:seed              # load data/ into Postgres (safe to re-run)
npm run db:seed-users        # create the test logins below
npm run dev                  # http://localhost:3000
```

Health check: `GET /api/health` reports the database status and catalogue counts (503 if the database is unreachable).

## Getting a test token

```bash
curl -X POST $APP_URL/api/eval/token \
  -H "content-type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru"}'
# -> { "token": "tg_...", "user": { ... } }
```

The body has the same shape as a `profile` in `data/intents.json`. Each call creates a new user that delivers to the city centre, so test runs never share a cart. Send the token as `Authorization: Bearer tg_...`. City, diet and allergen names are matched loosely ("Bangalore", "peanuts"), but an unknown allergen is rejected rather than ignored.

A logged-in user can also create a token for their own account with `POST /api/tokens`, for Claude Desktop or Cursor.

## Test logins

Password for all: `twiggy-demo-2026` (public demo accounts).

| Email | City | Diet | Allergens |
|---|---|---|---|
| veg@twiggy.test | Bengaluru | veg | peanut |
| jain@twiggy.test | Mumbai | jain | none |
| nonveg@twiggy.test | Chennai | nonveg | shellfish |
| soy@twiggy.test | Delhi | veg | soy |

## Auth API

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/auth/signup` | none | `{ email, password, city, name?, diet?, allergens?, address?, lat?, lng? }`, then logs in |
| `POST /api/auth/login` | none | `{ email, password }` sets an HttpOnly session cookie |
| `POST /api/auth/logout` | cookie | clears the session |
| `GET` / `PATCH /api/profile` | cookie or bearer | read or change diet, allergens, city, address |
| `POST /api/tokens` | cookie only | create an MCP bearer token (shown once) |
| `POST /api/eval/token` | none | eval user and token, see above |

## Genie (web chat)

Open `/login` (one-click test logins), then `/genie`. Replies stream in, each tool call shows as an expandable trace entry (input, output, refusal code), and the side panel shows the live cart and the latest order's status.

- **Same tools as outside assistants:** Genie connects to the same MCP server in-process, through an in-memory transport, so its tools and guardrails are identical to `/mcp`.
- **Models:** Gemini (`gemini-flash-latest`) first, falling back to Groq (`openai/gpt-oss-120b`) if Gemini fails to start a reply. Set `GOOGLE_GENERATIVE_AI_API_KEY` and/or `GROQ_API_KEY`; either one alone works. You can override the models with `GENIE_PRIMARY_MODEL` / `GENIE_FALLBACK_MODEL`.
- **Confirmation in code:** in the chat, `place_order` is refused if `preview_order` ran in the same turn, so the user always replies between the preview and the order.
- **AI SDK 6** is used rather than 7, because 7 needs Node 22.

## Connecting an AI assistant (MCP)

1. Get a token: log in and `POST /api/tokens`, or use `POST /api/eval/token` (see above).
2. Point your client at `$APP_URL/mcp` (Streamable HTTP) with the header `Authorization: Bearer tg_...`.

**Claude Code**

```bash
claude mcp add --transport http twiggy https://twiggy-genie-five-indol.vercel.app/mcp --header "Authorization: Bearer tg_..."
```

**Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-five-indol.vercel.app/mcp", "headers": { "Authorization": "Bearer tg_..." } } } }
```

**Claude Desktop** (`claude_desktop_config.json`, through the `mcp-remote` bridge)

```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["-y", "mcp-remote", "https://twiggy-genie-five-indol.vercel.app/mcp", "--header", "Authorization: Bearer tg_..."] } } }
```

**MCP Inspector:** `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter the URL and add the Authorization header.

Tools: `get_profile`, `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `clear_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `list_orders`, `cancel_order`. A guardrail refusal comes back as a tool error (`isError: true`) with `{ error, code }`, so the model can explain it to the user. The server also sends instructions covering confirmation, the ₹2,000 rule and untrusted restaurant text.

Smoke test: `npm run smoke:mcp -- http://localhost:3000` (17 checks, using the official MCP client).

## Commerce API

Every route takes the session cookie or `Authorization: Bearer tg_...`. A refusal comes back as `{ error, code }`, where `code` is stable (for example `allergen_conflict` or `reconfirm_total_required`).

| Route | Purpose |
|---|---|
| `GET /api/restaurants?q=&cuisine=&max_price=&max_eta=&min_spice=&include_closed=&limit=` | Restaurants in your city with dishes that fit your diet and allergens. Also says how many matching dishes were hidden as unsafe. |
| `GET /api/restaurants/:id/menu` | All dishes, each marked `safe_for_you` (with `why_not` if it isn't). |
| `GET` / `POST` / `PATCH` / `DELETE /api/cart` | View, add `{ dish_id, quantity?, replace_cart? }`, set a quantity (0 removes), empty. |
| `POST /api/orders/preview` | Freezes the cart and returns a `confirmation_id`, valid for 10 minutes. |
| `POST /api/orders` | `{ confirmation_id, confirm_total? }` places the previewed order. |
| `GET /api/orders`, `GET /api/orders/:id` (`latest` works) | Order list, and live status with a timeline. |
| `POST /api/orders/:id/cancel` | Allowed until the order is out for delivery. |

Smoke test (34 checks of the guardrails, against a running app): `npm run smoke -- http://localhost:3000`.

## Design decisions so far

- **Closed restaurants:** a restaurant with `is_open: false` never takes orders. Opening hours are shown for information only, so a test run at any hour behaves the same way.
- **Totals:** order total = sum of dish prices. No delivery fee or tax, so budget checks are exact.
- **ETA:** `prep_minutes` + travel time at 20 km/h along the straight-line (haversine) distance from the restaurant to the user's address.
- **Tokens:** only a SHA-256 hash of each bearer token is stored. Tokens can't create other tokens: that needs a login session.
- **Allergens:** an unknown allergen name is rejected (400), never dropped, so a typo can't silently switch off the allergen check.
- **Guardrails are refusals in code:** a dish that breaks your diet or allergens, or comes from a closed or other-city restaurant, can't be added to the cart. The cart is re-checked at preview, in case your profile changed in between.
- **Confirmation:** `place_order` needs a `confirmation_id` from `preview_order` that belongs to the same user, is unused, is under 10 minutes old and matches the cart exactly. Above ₹2,000 it also needs `confirm_total` equal to the total, so the agent must ask about the amount again.
- **One restaurant per order.** Adding from another restaurant is refused unless `replace_cart: true` is sent, after asking the user.
- **Search ignores restaurant names for cuisine** ("Biryani Express 31" serves desserts). A match by name alone is labelled `name_only_match`. Closed restaurants are left out of search unless named.
- **Order status** is computed from the time: placed (first minute), preparing (until the longest prep time), out for delivery (until the ETA), delivered. Cancelling is possible until it is out for delivery.
- **Default address:** users created from a city only get that city's centre (mean of its restaurants' coordinates).

See [`docs/G1-dataset-report.md`](docs/G1-dataset-report.md) for the dataset analysis, including the prompt-injection restaurants.

## AI usage log

| Date | Where AI helped | What I checked or changed myself |
|---|---|---|
| 22 Dec | Claude Code wrote a script to analyse the dataset: field values, label consistency, injected descriptions, and which intents are possible in which city. | Read every finding. Chose the rules for opening hours, totals and ETA myself (see design decisions). |
| 24 Dec | Claude Code scaffolded the Next.js app and the health check. | Reviewed each file; removed the starter assets. |
| 24 Dec | Claude Code drafted the Postgres schema, the migrate and seed scripts, and the database health check (G3). | Checked the seeded counts against the G1 report (120 restaurants, 3,000 dishes, 9 closed, allergen totals). |
| 24 Dec | Claude Code wrote the auth and profile API, MCP token issuing, the eval-token route and the test logins (G4). | Tested each route with curl: wrong password, unknown email, duplicate signup, bad allergen, token scope, logout. |
| 24 Dec | Claude Code wrote the commerce layer (search, menu, cart, preview/confirm, orders, tracking) with guardrails, the REST routes and a smoke test (G5). | Smoke test checks the G1 traps: intent 1's dishes, closed restaurants, soy and veg Chinese, misleading restaurant names, Spice House 7, the ₹2,000 rule. |
| 24 Dec | Claude Code wrote the MCP server (stateless Streamable HTTP at `/mcp`, 12 tools over the commerce layer) and an MCP smoke test (G6). | Ran the official MCP client against it: auth, tool list, a refusal, a full order, cancel, schema rejection. |
| 24 Dec | Claude Code wrote Genie (G7): chat route with in-process MCP, Gemini→Groq fallback, same-turn confirmation guard, login page and a functional chat page with tool trace and cart panel. | Checked the MCP wiring, the confirmation guard and the fallback with scripted mock models. Live model replies not yet tested (no API keys). |
