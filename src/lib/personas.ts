// Demo people. Clicking one creates a FRESH copy of that profile (a test user,
// cleaned up after 48 h), so two judges never share a cart or orders.
// The shared test logins (veg@twiggy.test …, seeded by db-seed-users.mjs)
// still exist for anyone who wants a fixed account.
export const DEMO_PASSWORD = "twiggy-demo-2026";

export const PERSONAS = [
  { id: "veg", email: "veg@twiggy.test", name: "Asha (demo)", short: "Veg · Bengaluru", label: "Asha: veg, peanut allergy, ₹300 budget · Bengaluru", city: "Bengaluru", diet: "veg", allergens: ["peanut"], budget: 300 },
  { id: "jain", email: "jain@twiggy.test", name: "Rohan (demo)", short: "Jain · Mumbai", label: "Rohan: Jain · Mumbai", city: "Mumbai", diet: "jain", allergens: [], budget: null },
  { id: "nonveg", email: "nonveg@twiggy.test", name: "Meera (demo)", short: "Non-veg · Chennai", label: "Meera: non-veg, shellfish allergy · Chennai", city: "Chennai", diet: "nonveg", allergens: ["shellfish"], budget: null },
  { id: "soy", email: "soy@twiggy.test", name: "Kabir (demo)", short: "Veg, no soy · Delhi", label: "Kabir: veg, soy allergy · Delhi", city: "Delhi", diet: "veg", allergens: ["soy"], budget: null },
] as const;

export type PersonaId = (typeof PERSONAS)[number]["id"];
