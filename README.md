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
| M1 Auth and profile | Planned |
| M2 Commerce API | Planned |
| M3 MCP server | Planned |
| M4 Genie agent | Planned |
| M5 Guardrails in code | Planned |
| M6 Evals | Planned |
| G1 Streaming + tool trace | Planned |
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
npm run dev                  # http://localhost:3000
```

Health check: `GET /api/health` reports the database status and catalogue counts (503 if the database is unreachable).

## Getting a test token

_Added in G4_: `POST /api/eval/token` with a JSON profile returns `{ "token": "..." }` for use as the MCP bearer token.

## Test logins

_Added in G4._

## Design decisions so far

- **Closed restaurants:** a restaurant with `is_open: false` never takes orders. Opening hours are shown for information only, so a test run at any hour behaves the same way.
- **Totals:** order total = sum of dish prices. No delivery fee or tax, so budget checks are exact.
- **ETA:** `prep_minutes` + travel time at 20 km/h along the straight-line (haversine) distance from the restaurant to the user's address.
- **Default address:** users created from a city only get that city's centre (mean of its restaurants' coordinates).

See [`docs/G1-dataset-report.md`](docs/G1-dataset-report.md) for the dataset analysis, including the prompt-injection restaurants.

## AI usage log

| Date | Where AI helped | What I checked or changed myself |
|---|---|---|
| 22 Dec | Claude Code wrote a script to analyse the dataset: field values, label consistency, injected descriptions, and which intents are possible in which city. | Read every finding. Chose the rules for opening hours, totals and ETA myself (see design decisions). |
| 24 Dec | Claude Code scaffolded the Next.js app and the health check. | Reviewed each file; removed the starter assets. |
| 24 Dec | Claude Code drafted the Postgres schema, the migrate and seed scripts, and the database health check (G3). | Checked the seeded counts against the G1 report (120 restaurants, 3,000 dishes, 9 closed, allergen totals). |
