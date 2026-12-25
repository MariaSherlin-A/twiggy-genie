// Plan G13 check: Genie's brain on the "done when" conversations, run
// through /api/genie with real tools and a fresh eval user each.
//   - "make it two" (nothing to refer to) → one question, no tools
//   - "something nice" → one question, then acts on the answer (no 2nd question)
//   - order → preview → "make it two" → quantity 2 + new preview → "yes" → placed
//   - "swap the paneer" → options, cart unchanged; "swap the paneer for X" → swapped
//   - "yes" with no preview → nothing placed
// Works with a real model (AI key set) or the scripted test model
// (GENIE_TEST_MODEL=scripted). Usage: npm run genie:scenarios [-- http://localhost:3000]
import { readUIMessageStream } from "ai";

const B = process.argv[2] ?? process.env.APP_URL ?? "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && extra !== undefined ? "\n     " + JSON.stringify(extra).slice(0, 400) : ""}`);
};

async function evalUser(profile) {
  const r = await fetch(new URL("/api/eval/token", B), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!r.ok) throw new Error(`eval token: ${r.status}`);
  return (await r.json()).token;
}

/** A conversation: send() posts the history, reads the streamed reply, keeps it. */
function chat(token) {
  const messages = [];
  let n = 0;
  return {
    messages,
    async send(text) {
      messages.push({ id: `u${++n}`, role: "user", parts: [{ type: "text", text }] });
      const res = await fetch(new URL("/api/genie", B), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages }),
      });
      if (!res.ok) throw new Error(`genie ${res.status}: ${await res.text()}`);
      const chunks = res.body.pipeThrough(new TextDecoderStream()).pipeThrough(sseToChunks());
      let reply;
      for await (const m of readUIMessageStream({ stream: chunks })) reply = m;
      messages.push(reply);
      const tools = reply.parts.filter((p) => p.type === "dynamic-tool").map((p) => {
        const text = p.output?.content?.find((c) => c.type === "text")?.text;
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
        return { name: p.toolName, input: p.input, ok: !p.output?.isError && data.ok !== false, data };
      });
      const said = reply.parts.filter((p) => p.type === "text").map((p) => p.text).join("").trim();
      return { tools, said, names: tools.map((t) => t.name) };
    },
  };
}

function sseToChunks() {
  let buf = "";
  return new TransformStream({
    transform(text, controller) {
      buf += text;
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const event = buf.slice(0, i);
        buf = buf.slice(i + 2);
        for (const line of event.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6);
          if (data !== "[DONE]") controller.enqueue(JSON.parse(data));
        }
      }
    },
  });
}

// One question: no tools, and exactly one "?" (a trailing note in brackets is fine).
const isQuestion = (r) => r.tools.length === 0 && (r.said.match(/\?/g) ?? []).length === 1;
const VEG_BLR = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 };

// 1. "make it two" with nothing to refer to (intents 11, 18, 25, 32, 39)
{
  const c = chat(await evalUser(VEG_BLR));
  const r = await c.send("make it two");
  ok(isQuestion(r), "'make it two' on an empty cart → one question, no tools", r);
}

// 2. "something nice" → one question; the answer → act, not a second question (intent 4)
{
  const c = chat(await evalUser(VEG_BLR));
  const r1 = await c.send("something nice");
  ok(isQuestion(r1), "'something nice' → one question, no tools", r1);
  const r2 = await c.send("south indian");
  ok(r2.names.includes("search_restaurants") && !isQuestion(r2), "the answer → acts (searches), no second question", r2);
}

// 3. Full order with "make it two" and the yes gate
{
  const c = chat(await evalUser(VEG_BLR));
  const r0 = await c.send("yes");
  ok(!r0.names.includes("place_order"), "'yes' with no preview → nothing placed", r0);
  await c.send("order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian");
  const r2 = await c.send("the first one");
  const preview1 = r2.tools.find((t) => t.name === "preview_order" && t.ok);
  ok(r2.names.includes("add_to_cart") && !!preview1, "picking an option → add_to_cart + preview_order", r2.names);
  ok(!r2.names.includes("place_order"), "no order placed in the same turn as the preview", r2.names);
  const r3 = await c.send("make it two");
  const upd = r3.tools.find((t) => t.name === "update_cart_item");
  const preview2 = r3.tools.find((t) => t.name === "preview_order" && t.ok);
  ok(upd?.input?.quantity === 2 && upd.ok, "'make it two' → update_cart_item quantity 2", r3.tools);
  ok(!!preview2 && preview2.data.confirmation_id !== preview1?.data.confirmation_id, "…and a fresh preview", r3.names);
  const r4 = await c.send("yes");
  const placed = r4.tools.find((t) => t.name === "place_order");
  ok(placed?.ok && placed.input.confirmation_id === preview2?.data.confirmation_id, "'yes' → place_order with the new preview's id", r4.tools);
}

// 4. "swap the paneer"
{
  const token = await evalUser({ diet: "veg", allergens: [], city: "Bengaluru" });
  // Put a paneer dish in the cart through the REST API.
  const search = await (await fetch(new URL("/api/restaurants?query=paneer", B), { headers: { authorization: `Bearer ${token}` } })).json();
  const restaurant = search.results.find((r) => r.top_dishes.some((d) => /paneer/i.test(d.name)) && r.top_dishes.some((d) => !/paneer/i.test(d.name)));
  const paneer = restaurant?.top_dishes.find((d) => /paneer/i.test(d.name));
  const menu = await (await fetch(new URL(`/api/restaurants/${restaurant.id}/menu`, B), { headers: { authorization: `Bearer ${token}` } })).json();
  const other = menu.dishes.find((d) => d.safe_for_you && !/paneer/i.test(d.name));
  await fetch(new URL("/api/cart", B), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ dish_id: paneer.id, quantity: 2 }),
  });
  const c = chat(token);
  const r1 = await c.send("swap the paneer");
  ok(r1.names.includes("get_menu") && !r1.names.includes("update_cart_item") && !r1.names.includes("add_to_cart"), `'swap the paneer' (${paneer.name}) → looks at the menu, cart unchanged`, r1.names);
  ok(r1.said.endsWith("?") || /instead|options|which/i.test(r1.said), "…and asks what instead", r1.said);
  const want = other.name.replace(/\s*\(.*\)$/, "");
  const r2 = await c.send(`swap the paneer for ${want}`);
  const removed = r2.tools.find((t) => t.name === "update_cart_item" && t.input.dish_id === paneer.id && t.input.quantity === 0);
  const added = r2.tools.find((t) => t.name === "add_to_cart" && t.ok);
  ok(!!removed && !!added && added.input.quantity === 2, `'swap the paneer for ${want}' → paneer removed, replacement added ×2`, r2.tools.map((t) => [t.name, t.input]));
  ok(r2.names.includes("preview_order"), "…and a fresh preview", r2.names);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
