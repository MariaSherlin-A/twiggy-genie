// Smoke test for the MCP server at /mcp, using the official MCP client.
// Creates a throwaway eval user, then lists tools and runs a full order.
// Usage: npm run smoke:mcp [-- http://localhost:3000]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const B = process.argv[2] ?? process.env.APP_URL ?? "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${extra !== undefined ? "  " + JSON.stringify(extra) : ""}`);
};

async function connect(token) {
  const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", B), {
    requestInit: { headers: token ? { authorization: `Bearer ${token}` } : {} },
  });
  await client.connect(transport);
  return client;
}
const parse = (res) => JSON.parse(res.content[0].text);
async function tool(client, name, args = {}) {
  const res = await client.callTool({ name, arguments: args });
  return { isError: !!res.isError, data: parse(res) };
}

// No token -> 401
const noAuth = await fetch(new URL("/mcp", B), {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
ok(noAuth.status === 401 && noAuth.headers.get("www-authenticate")?.startsWith("Bearer"), "no token -> 401 + WWW-Authenticate");
const get = await fetch(new URL("/mcp", B));
ok(get.status === 405, "GET /mcp -> 405");

const tokRes = await fetch(new URL("/api/eval/token", B), {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }),
});
const { token } = await tokRes.json();
const c = await connect(token);

ok(!!c.getInstructions()?.includes("preview_order"), "server sends instructions");
const { tools } = await c.listTools();
const names = tools.map((t) => t.name);
const required = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
ok(required.every((n) => names.includes(n)), "all 8 required tools listed", names);

let r = await tool(c, "get_profile");
ok(r.data.user.city === "Bengaluru" && r.data.user.diet === "veg", "get_profile");

r = await tool(c, "search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 30 });
ok(!r.isError && r.data.results.length > 0 && typeof r.data.note === "string", "search_restaurants with untrusted-data note");

r = await tool(c, "get_menu", { restaurant_id: "R001" });
ok(!r.isError && r.data.dishes.length === 25, "get_menu R001");

r = await tool(c, "add_to_cart", { dish_id: "D0002" });
ok(r.isError && r.data.code === "diet_conflict", "add non-veg -> tool error diet_conflict", r.data.message);

r = await tool(c, "add_to_cart", { dish_id: "D0001", quantity: 2 });
ok(!r.isError && r.data.cart.total === 686, "add_to_cart D0001 x2", r.data.cart?.total);

r = await tool(c, "update_cart_item", { dish_id: "D0001", quantity: 1 });
ok(!r.isError && r.data.total === 343, "update_cart_item to 1");

r = await tool(c, "place_order", { confirmation_id: "CNF-NOTREAL1" });
ok(r.isError && r.data.code === "confirmation_invalid", "place_order without preview refused");

const pv = await tool(c, "preview_order");
ok(!pv.isError && pv.data.confirmation_id?.startsWith("CNF-") && pv.data.next_step, "preview_order", pv.data.total);

r = await tool(c, "place_order", { confirmation_id: pv.data.confirmation_id });
ok(!r.isError && r.data.order_id?.startsWith("ORD-") && r.data.deliver_to === "City centre, Bengaluru", "place_order", r.data.status);
const orderId = r.data.order_id;

r = await tool(c, "track_order");
ok(!r.isError && r.data.order_id === orderId, "track_order latest", r.data.status);

r = await tool(c, "list_orders");
ok(!r.isError && r.data.orders[0].order_id === orderId, "list_orders");

r = await tool(c, "cancel_order", { order_id: orderId });
ok(!r.isError && r.data.status === "cancelled", "cancel_order");

await tool(c, "add_to_cart", { dish_id: "D0001" });
r = await tool(c, "clear_cart");
ok(!r.isError && r.data.items.length === 0, "clear_cart");

r = await tool(c, "get_menu", { restaurant_id: "R023" });
ok(!r.isError && r.data.restaurant.description_flagged === true, "injected description hidden over MCP");

// Every call above was checked by the client against the tool's output schema.
// Bad argument types are rejected by the schema, not passed through
const bad = await c.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 500 } });
ok(bad.isError, "quantity 500 rejected by input schema");
const eleven = await c.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 11 } });
ok(eleven.isError, "quantity 11 rejected (max 10)");

await c.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
