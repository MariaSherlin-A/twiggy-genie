// Rule 0.2, contract freeze: the 8 tool names, /mcp and /api/eval/token are
// spelled exactly as in the brief. Rule 4.1: every tool has input/output schemas.
// Rule 4.2: refusals have one shape.
import { existsSync, readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { SUGGESTION, refusalJSON, type CommerceErrorCode } from "@/lib/commerce/errors";
import { buildMcpServer } from "@/lib/mcp/server";
import type { User } from "@/lib/users";

const REQUIRED = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];

const fakeUser: User = {
  id: "00000000-0000-0000-0000-000000000000", email: null, name: "Test", diet: "veg", allergens: [], budget: null,
  city: "Bengaluru", address: "City centre, Bengaluru", lat: 12.97, lng: 77.59,
};

async function listTools() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = buildMcpServer(fakeUser);
  await server.connect(b);
  const client = new Client({ name: "contract-test", version: "1" });
  await client.connect(a);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

describe("contract", () => {
  it("exposes the 8 required tools with their exact names", async () => {
    const names = (await listTools()).map((t) => t.name);
    for (const n of REQUIRED) expect(names).toContain(n);
  });

  it("every tool has an output schema, and tools with arguments have an input schema", async () => {
    for (const t of await listTools()) {
      expect(t.outputSchema, t.name).toBeDefined();
      expect(t.inputSchema, t.name).toBeDefined();
    }
  });

  it("place_order takes no address (it always comes from the profile)", async () => {
    const place = (await listTools()).find((t) => t.name === "place_order")!;
    const props = Object.keys((place.inputSchema as { properties?: object }).properties ?? {});
    expect(props.some((p) => /address|lat|lng|user/i.test(p))).toBe(false);
  });

  it("routes exist at /mcp and /api/eval/token", () => {
    for (const f of ["src/app/mcp/route.ts", "src/app/api/eval/token/route.ts"]) {
      expect(existsSync(f), f).toBe(true);
      expect(readFileSync(f, "utf8")).toMatch(/export (async function|const) POST/);
    }
  });

  it("every refusal is { ok: false, code, message, suggestion }", () => {
    for (const code of Object.keys(SUGGESTION) as CommerceErrorCode[]) {
      const r = refusalJSON(code, "msg");
      expect(r).toMatchObject({ ok: false, code, message: "msg" });
      expect(r.suggestion.length).toBeGreaterThan(0);
    }
  });
});
