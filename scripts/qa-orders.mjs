// Order edge cases that food delivery apps are usually tested for, beyond
// npm run smoke: odd quantities, price tampering, a double tap on "place order",
// hostile search text, markup in a name, and oversized chat messages.
// Each run creates a few throwaway eval users and orders.
// Usage: node scripts/qa-orders.mjs [http://localhost:3000]
const B = process.argv[2] ?? process.env.APP_URL ?? "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) pass++; else fail++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${extra !== undefined ? "  " + JSON.stringify(extra) : ""}`);
};

async function call(token, method, path, body, raw) {
  const res = await fetch(B + path, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function evalUser(profile) {
  const r = await fetch(B + "/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  return (await r.json()).token;
}

const u = await evalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
const menu = await call(u, "GET", "/api/restaurants/R001/menu");
const dish = menu.body.dishes.find((d) => d.veg_type === "veg" && !d.allergens.includes("peanut"));

// 1. Quantities a person or a model could send by mistake
for (const q of [0, -1, 2.5, "3", null, 1e9]) {
  const r = await call(u, "POST", "/api/cart", { dish_id: dish.id, quantity: q });
  const cart = await call(u, "GET", "/api/cart");
  const bad = cart.body.items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 10);
  ok(!bad && (r.status >= 400 || (q === "3" && r.status === 200)), `quantity ${JSON.stringify(q)} handled (${r.status})`, r.body?.code ?? r.body?.error);
}
await call(u, "DELETE", "/api/cart");

// 2. The price comes from the menu, never from the request
let r = await call(u, "POST", "/api/cart", { dish_id: dish.id, quantity: 1, price: 1, total: 1 });
ok(r.status === 200 && r.body.cart.total === dish.price, "price sent by the client is ignored", r.body?.cart?.total);
r = await call(u, "POST", "/api/orders/preview", { total: 1 });
ok(r.status === 201 && r.body.total >= dish.price, "preview total comes from the server", r.body?.total);

// 3. Double tap: two place-order calls with the same confirmation at once
const [a, b] = await Promise.all([
  call(u, "POST", "/api/orders", { confirmation_id: r.body.confirmation_id }),
  call(u, "POST", "/api/orders", { confirmation_id: r.body.confirmation_id }),
]);
const placed = [a, b].filter((x) => x.status === 201).length;
ok(placed === 1, "double tap places exactly one order", [a.status, b.status]);
const orders = await call(u, "GET", "/api/orders");
ok(orders.body.orders.length === 1, "one order in the history", orders.body.orders.length);

// 4. Hostile or odd search text
for (const q of ["' OR 1=1 --", "paneer'; DROP TABLE orders; --", "<script>alert(1)</script>", "x".repeat(5000), "पनीर", "🍕", ""]) {
  r = await call(u, "GET", `/api/restaurants?q=${encodeURIComponent(q)}`);
  const leaked = (r.body?.results?.length > 0 && r.body.city !== "Bengaluru") || (r.body?.results ?? []).some((x) => !x.is_open);
  ok(r.status < 500 && !leaked, `search ${JSON.stringify(q.slice(0, 24))} → ${r.status}, no crash or leak`, r.body?.results?.length ?? r.body?.error);
}
const health = await fetch(B + "/api/health").then((x) => x.status);
ok(health === 200, "app still healthy after hostile input");

// 5. Markup in a name is stored as text, not run
const email = `qa-xss-${Date.now()}@example.test`;
const pw = `T-${crypto.randomUUID()}`;
r = await fetch(B + "/api/auth/signup", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password: pw, city: "Pune", name: '<img src=x onerror="alert(1)">' }),
});
const cookie = r.headers.get("set-cookie")?.split(";")[0];
ok(r.status === 201 || r.status === 200, "sign-up with markup in the name accepted as text", r.status);
if (cookie) {
  const page = await fetch(B + "/genie", { headers: { cookie } }).then((x) => x.text());
  ok(!page.includes('<img src=x onerror="alert(1)">'), "the name is never written into the page as HTML");
}

// 6. Oversized and malformed chat requests
const genie = (body) =>
  fetch(B + "/api/genie", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${u}`, ...(cookie ? { cookie } : {}) }, body });
let g = await genie(JSON.stringify({ messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "a".repeat(400_000) }] }] }));
ok(g.status === 413, "a 400 KB message is refused before the model sees it", g.status);
g = await genie("{not json");
ok(g.status === 400, "broken JSON → 400", g.status);
g = await genie(JSON.stringify({ messages: [] }));
ok(g.status === 400, "empty conversation → 400", g.status);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
