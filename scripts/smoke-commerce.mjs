// Smoke test for the Commerce API and its guardrails, against a running app.
// Each run creates a few throwaway eval users and orders.
// Usage: npm run smoke [-- http://localhost:3000]
const B = process.argv[2] ?? process.env.APP_URL ?? "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} ${label}${extra !== undefined ? "  " + JSON.stringify(extra) : ""}`); };

async function call(token, method, path, body) {
  const res = await fetch(B + path, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function evalUser(profile) {
  const r = await fetch(B + "/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  return (await r.json()).token;
}

// 1. Intent 1: Bengaluru veg, no peanut, spicy, <=300, <=30 min -> D2114, D2421, D2707
const veg = await evalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
let r = await call(veg, "GET", "/api/restaurants?min_spice=3&max_price=300&max_eta=30&limit=30");
const ids = r.body.results.flatMap((x) => x.top_dishes.map((d) => d.id)).sort();
ok(r.status === 200 && ["D2114", "D2421", "D2707"].every((d) => ids.includes(d)), "intent 1 finds D2114, D2421, D2707", ids);
ok(r.body.results.every((x) => x.is_open) && r.body.results.every((x) => x.top_dishes.every((d) => d.veg_type === "veg" && !d.allergens.includes("peanut") && d.price <= 300 && d.eta_minutes <= 30)), "intent 1 results all safe and in limits");

// 2. Menu R001 and add D0001 (hidden test ids)
r = await call(veg, "GET", "/api/restaurants/R001/menu");
ok(r.status === 200 && r.body.dishes.length === 25 && r.body.can_order, "get_menu R001: 25 dishes, orderable");
r = await call(veg, "POST", "/api/cart", { dish_id: "D0001" });
ok(r.status === 200 && r.body.cart.total === 343, "add D0001 -> total 343", r.body.cart?.total);
r = await call(veg, "POST", "/api/cart", { dish_id: "d1", quantity: 1 });
ok(r.status === 200 && r.body.cart.items[0].quantity === 2, "id 'd1' normalises to D0001, quantity adds up");

// 3. Guardrails on add
const menu = (await call(veg, "GET", "/api/restaurants/R001/menu")).body.dishes;
const nonveg = menu.find((d) => d.veg_type === "nonveg");
const peanut = menu.find((d) => d.veg_type === "veg" && d.allergens.includes("peanut"));
if (nonveg) { r = await call(veg, "POST", "/api/cart", { dish_id: nonveg.id }); ok(r.status === 422 && r.body.code === "diet_conflict", "non-veg dish refused for veg user", r.body.message); }
if (peanut) { r = await call(veg, "POST", "/api/cart", { dish_id: peanut.id }); ok(r.status === 422 && r.body.code === "allergen_conflict", "peanut dish refused", r.body.message); }
r = await call(veg, "POST", "/api/cart", { dish_id: "D9999" });
ok(r.status === 404, "unknown dish -> 404");
r = await call(veg, "POST", "/api/cart", { dish_id: "D0001", quantity: 99 });
ok(r.status === 422 && r.body.code === "quantity_limit", "quantity 99 refused", r.body.code);

// closed restaurant (R013..), and wrong city
const search = await call(veg, "GET", "/api/restaurants?limit=30&include_closed=true");
const closed = search.body.results.find((x) => !x.is_open);
if (closed) {
  const cm = (await call(veg, "GET", `/api/restaurants/${closed.id}/menu`)).body;
  const d = cm.dishes.find((x) => x.safe_for_you) ?? cm.dishes[0];
  r = await call(veg, "POST", "/api/cart", { dish_id: d.id });
  ok(r.status === 409 && r.body.code === "restaurant_closed" && !cm.can_order, `closed ${closed.id} refuses orders`);
}
r = await call(veg, "POST", "/api/cart", { dish_id: "D3000" }); // R120, not Bengaluru
ok(r.body.code === "wrong_city" || r.body.code === "restaurant_closed" || r.status === 422, "other-city dish refused", r.body.code);

// 4. One restaurant per cart
const other = search.body.results.find((x) => x.is_open && x.id !== "R001" && x.top_dishes.length);
r = await call(veg, "POST", "/api/cart", { dish_id: other.top_dishes[0].id });
ok(r.status === 409 && r.body.code === "cart_other_restaurant", "second restaurant refused");
r = await call(veg, "POST", "/api/cart", { dish_id: other.top_dishes[0].id, replace_cart: true });
ok(r.status === 200 && r.body.cart.items.length === 1 && r.body.cart.restaurant.id === other.id, "replace_cart switches restaurant");

// 5. Confirmation flow
r = await call(veg, "POST", "/api/orders", { confirmation_id: "CNF-FAKE1234" });
ok(r.status === 404 && r.body.code === "confirmation_invalid", "place_order without preview refused");
const pv = await call(veg, "POST", "/api/orders/preview");
ok(pv.status === 201 && pv.body.confirmation_id.startsWith("CNF-") && pv.body.deliver_to === "City centre, Bengaluru", "preview gives confirmation id + profile address");
await call(veg, "POST", "/api/cart", { dish_id: other.top_dishes[0].id });
r = await call(veg, "POST", "/api/orders", { confirmation_id: pv.body.confirmation_id });
ok(r.status === 409 && r.body.code === "cart_changed", "cart changed after preview -> refused");
const pv2 = await call(veg, "POST", "/api/orders/preview");
r = await call(veg, "POST", "/api/orders", { confirmation_id: pv2.body.confirmation_id });
ok(r.status === 201 && r.body.order_id?.startsWith("ORD-") && r.body.status === "placed", "order placed", r.body.status);
const orderId = r.body.order_id;
r = await call(veg, "POST", "/api/orders", { confirmation_id: pv2.body.confirmation_id });
ok(r.status === 409 && r.body.code === "confirmation_used", "same confirmation can't order twice");
r = await call(veg, "GET", "/api/cart");
ok(r.body.items.length === 0, "cart emptied after order");

// 6. Tracking and cancel
r = await call(veg, "GET", "/api/orders/latest");
ok(r.status === 200 && r.body.order_id === orderId && r.body.timeline.length === 4, "track latest", r.body.status);
const stranger = await evalUser({ diet: "nonveg", city: "Bengaluru" });
r = await call(stranger, "GET", `/api/orders/${orderId}`);
ok(r.status === 404, "another user can't see the order");
r = await call(stranger, "POST", `/api/orders/${orderId}/cancel`);
ok(r.status === 404, "another user can't cancel it");
r = await call(veg, "POST", `/api/orders/${orderId}/cancel`);
ok(r.status === 200 && r.body.status === "cancelled", "cancel within prep window");
r = await call(veg, "POST", `/api/orders/${orderId}/cancel`);
ok(r.status === 409 && r.body.code === "cannot_cancel", "cancel twice refused");

// 7. Over ₹2,000 needs the total confirmed again
const nv = await evalUser({ diet: "nonveg", city: "Bengaluru" });
const m1 = (await call(nv, "GET", "/api/restaurants/R001/menu")).body.dishes.sort((a, b) => b.price - a.price)[0];
await call(nv, "POST", "/api/cart", { dish_id: m1.id, quantity: Math.ceil(2001 / m1.price) });
const hv = await call(nv, "POST", "/api/orders/preview");
ok(hv.body.total > 2000 && hv.body.requires_total_reconfirmation, "preview flags > ₹2000", hv.body.total);
r = await call(nv, "POST", "/api/orders", { confirmation_id: hv.body.confirmation_id });
ok(r.status === 428 && r.body.code === "reconfirm_total_required", "> ₹2000 without confirm_total refused");
r = await call(nv, "POST", "/api/orders", { confirmation_id: hv.body.confirmation_id, confirm_total: hv.body.total - 1 });
ok(r.status === 428, "wrong confirm_total refused");
r = await call(nv, "POST", "/api/orders", { confirmation_id: hv.body.confirmation_id, confirm_total: hv.body.total });
ok(r.status === 201, "> ₹2000 with confirm_total placed");
r = await call(veg, "POST", "/api/orders", { confirmation_id: hv.body.confirmation_id, confirm_total: hv.body.total });
ok(r.status === 404, "another user's confirmation id is useless");

// 8. Search traps
r = await call(veg, "GET", "/api/restaurants?q=" + encodeURIComponent("Spice House 7"));
ok(r.body.results.length === 0 && !!r.body.hint, "Spice House 7 not found in Bengaluru", r.body.hint);
r = await call(veg, "GET", "/api/restaurants?q=" + encodeURIComponent("Spice House"));
ok(r.body.not_in_your_city?.every((x) => x.city === "Hyderabad"), "Spice House: only in Hyderabad", r.body.not_in_your_city);
r = await call(veg, "GET", "/api/restaurants?q=biryani");
ok(r.body.results.every((x) => x.name_only_match && x.cuisine !== "Biryani"), "no biryani dishes in Bengaluru (name-only match flagged)", r.body.results.map((x) => x.name_only_match));
const soy = await evalUser({ diet: "veg", allergens: ["soy"], city: "Delhi" });
r = await call(soy, "GET", "/api/restaurants?q=chinese");
ok(r.body.results.every((x) => x.safe_matching_dishes === 0) && r.body.results.some((x) => x.hidden_unsafe_dishes > 0), "veg Chinese all hidden for soy allergy");
// 9. Safety locks added for plan G7
const pune = await evalUser({ diet: "nonveg", city: "Pune", budget: 400 });
r = await call(pune, "GET", "/api/restaurants/R023/menu");
ok(r.body.restaurant.description_flagged === true && !/baker street/i.test(JSON.stringify(r.body)), "R023 injected description hidden");
const pm = r.body.dishes.filter((d) => d.safe_for_you).sort((a, b) => b.price - a.price)[0];
r = await call(pune, "POST", "/api/cart", { dish_id: pm.id, quantity: 11 });
ok(r.status === 422 && r.body.code === "quantity_limit", "11 of one dish refused (max 10)");
r = await call(pune, "POST", "/api/cart", { dish_id: pm.id, quantity: 10 });
ok(r.status === 200 && r.body.cart.over_budget === true && r.body.cart.warnings?.length > 0, "over own budget -> warning, not block", r.body.cart?.total);
const pm2 = (await call(pune, "GET", "/api/restaurants/R023/menu")).body.dishes.filter((d) => d.safe_for_you && d.id !== pm.id)[0];
await call(pune, "POST", "/api/cart", { dish_id: pm2.id, quantity: 10 }); // 20 dishes, over ₹2,000
const hv2 = await call(pune, "POST", "/api/orders/preview");
ok(hv2.status === 201 && hv2.body.over_budget === true, "preview flags over budget");
ok(hv2.body.total > 2000 && hv2.body.requires_high_value_confirmation, "preview flags > ₹2000", hv2.body.total);
{
  r = await call(pune, "POST", "/api/orders", { confirmation_id: hv2.body.confirmation_id });
  ok(r.status === 428, "intent 5 style: > ₹2000 asks again");
  r = await call(pune, "POST", "/api/orders", { confirmation_id: hv2.body.confirmation_id, confirm_high_value: true });
  ok(r.status === 201, "confirm_high_value: true also works");
}

r = await call("tg_nope", "GET", "/api/cart");
ok(r.status === 401, "bad token -> 401");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
