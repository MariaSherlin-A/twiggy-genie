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

## Data model

_Added in G3._
