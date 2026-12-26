// Site-wide QA checks that the commerce and MCP smoke tests don't cover:
// pages, sign-up and login validation, sessions, locked APIs, bad input and
// page speed. Prints PASS/FAIL per check and exits non-zero on a failure.
//
//   node scripts/qa-site.mjs <base-url> [--auth]
//
// --auth also runs the sign-up / login checks, which create one throwaway
// account (qa-<random>@example.com). Use it against a local or test copy.
import { randomBytes } from "node:crypto";

const B = process.argv[2] ?? "http://localhost:3000";
const AUTH = process.argv.includes("--auth");
let pass = 0;
let fail = 0;
const ok = (cond, label, extra) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && extra !== undefined ? ` (${typeof extra === "string" ? extra : JSON.stringify(extra)})` : ""}`);
};

async function req(path, { method = "GET", body, cookie, raw, headers = {} } = {}) {
  const t0 = Date.now();
  const r = await fetch(new URL(path, B), {
    method,
    redirect: "manual",
    headers: { ...(body !== undefined || raw ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* page */
  }
  const setCookie = r.headers.getSetCookie?.() ?? [];
  return { status: r.status, json, text, headers: r.headers, ms: Date.now() - t0, cookie: setCookie.map((c) => c.split(";")[0]).join("; ") };
}

// ---- pages ----------------------------------------------------------------
console.log(`\n# Pages (${B})`);
for (const [path, want] of [["/", 200], ["/login", 200], ["/connect", 200]]) {
  const r = await req(path);
  ok(r.status === want || (path === "/connect" && [200, 307, 308].includes(r.status)), `${path} answers ${want}`, r.status);
  ok(r.ms < 4000, `${path} answers within 4 s (${r.ms} ms)`, r.ms);
}
let r = await req("/genie");
ok([200, 307, 308].includes(r.status), `/genie logged out: page or redirect, never an error (${r.status})`, r.status);
r = await req("/no-such-page-" + randomBytes(3).toString("hex"));
ok(r.status === 404 && /not found|404|couldn/i.test(r.text), "unknown page: friendly 404", r.status);
r = await req("/api/health");
ok(r.status === 200 && r.json?.ok && r.json?.db?.dishes === 3000, "health: ok, database has 3,000 dishes", r.json);

// ---- security basics --------------------------------------------------------
console.log("\n# Security basics");
r = await req("/");
ok(!/DATABASE_URL|postgres(ql)?:\/\/|gsk_|AIza|JWT_SECRET/.test(r.text), "home page leaks no secrets");
ok(r.headers.get("x-powered-by") === null, "no X-Powered-By header", r.headers.get("x-powered-by"));
const login = await req("/login");
ok(!/DATABASE_URL|postgres(ql)?:\/\/|gsk_|AIza/.test(login.text), "login page leaks no secrets");

// ---- locked APIs --------------------------------------------------------------
console.log("\n# Private APIs refuse a logged-out caller");
for (const [method, path, body] of [
  ["GET", "/api/profile"],
  ["GET", "/api/cart"],
  ["POST", "/api/cart", { dish_id: "D0001" }],
  ["GET", "/api/orders"],
  ["POST", "/api/orders/preview"],
  ["POST", "/api/genie", { messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "hi" }] }] }],
  ["GET", "/api/tokens"],
]) {
  r = await req(path, { method, body });
  ok(r.status === 401, `${method} ${path} → 401`, r.status);
}
r = await req("/api/cart", { headers: { authorization: "Bearer tg_not_a_real_token" } });
ok(r.status === 401, "a made-up bearer token → 401", r.status);
r = await req("/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
ok(r.status === 401, "MCP without a token → 401", r.status);

// ---- bad input ------------------------------------------------------------------
console.log("\n# Bad input is refused politely");
r = await req("/api/auth/login", { method: "POST", raw: "{not json" });
ok(r.status === 400 && r.json?.message, "login with broken JSON → 400 with a message", r.status);
r = await req("/api/auth/login", { method: "POST", body: { email: "nobody-" + randomBytes(3).toString("hex") + "@example.com", password: "wrong-password-123" } });
ok(r.status === 401, "login with an unknown email → 401", r.status);

if (AUTH) {
  console.log("\n# Sign-up, login, profile, logout (creates one throwaway account)");
  const email = `qa-${randomBytes(4).toString("hex")}@example.com`;
  const password = randomBytes(12).toString("base64url");
  const base = { email, password, city: "Pune", diet: "veg", allergens: ["peanut"], name: "QA Script", budget: 350 };

  r = await req("/api/auth/signup", { method: "POST", body: { ...base, password: "short" } });
  ok(r.status === 400 && r.json?.details?.some((d) => d.path === "password"), "sign-up with a 5-letter password → 400 (password)", r.status);
  r = await req("/api/auth/signup", { method: "POST", body: { ...base, email: "not-an-email" } });
  ok(r.status === 400 && r.json?.details?.some((d) => d.path === "email"), "sign-up with a bad email → 400 (email)", r.status);
  r = await req("/api/auth/signup", { method: "POST", body: { ...base, allergens: ["penut"] } });
  ok(r.status === 400, "sign-up with a misspelt allergy → 400, never silently dropped", r.status);
  r = await req("/api/auth/signup", { method: "POST", body: { ...base, city: "Atlantis" } });
  ok(r.status === 400, "sign-up in a city Twiggy doesn't serve → 400", r.status);

  r = await req("/api/auth/signup", { method: "POST", body: base });
  ok(r.status === 201 && r.json?.user?.email === email && !!r.cookie, "sign-up → 201, logged in with a session cookie", r.status);
  ok(!JSON.stringify(r.json).includes(password) && !/password_?hash/i.test(JSON.stringify(r.json)), "sign-up response holds no password or hash");
  let cookie = r.cookie;

  r = await req("/api/profile", { cookie });
  const u = r.json?.user;
  ok(r.status === 200 && u?.city === "Pune" && u?.diet === "veg" && u?.allergens?.includes("peanut") && u?.budget === 350, "profile keeps city, diet, allergy and budget from sign-up", u);

  r = await req("/api/restaurants?limit=30", { cookie });
  const dishes = (r.json?.results ?? []).flatMap((x) => x.top_dishes ?? []);
  ok(r.status === 200 && dishes.length > 0 && dishes.every((d) => d.veg_type === "veg" && !d.allergens.includes("peanut")), "a new account's search is already filtered by its own rules", dishes.length);

  r = await req("/api/profile", { method: "PATCH", cookie, body: { budget: 500 } });
  ok(r.status === 200 && r.json?.user?.budget === 500, "profile edit: budget 350 → 500", r.status);

  r = await req("/api/auth/signup", { method: "POST", body: { ...base, email: email.toUpperCase() } });
  ok(r.status === 409, "signing up again with the same email (any case) → 409", r.status);

  r = await req("/api/auth/logout", { method: "POST", cookie });
  ok(r.status === 204, "logout → 204", r.status);
  const cleared = r.cookie;
  r = await req("/api/profile", { cookie: cleared || "twiggy_session=" });
  ok(r.status === 401, "after logout the session no longer works", r.status);

  r = await req("/api/auth/login", { method: "POST", body: { email, password: password + "x" } });
  ok(r.status === 401, "login with the wrong password → 401", r.status);
  r = await req("/api/auth/login", { method: "POST", body: { email: email.toUpperCase(), password } });
  ok(r.status === 200 && !!r.cookie, "login again (email in capitals) → 200 with a new session", r.status);
  cookie = r.cookie;
  r = await req("/api/profile", { cookie });
  ok(r.status === 200 && r.json?.user?.budget === 500, "the edit survived logout and login", r.json?.user?.budget);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
