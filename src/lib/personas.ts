// Demo people (test logins seeded by scripts/db-seed-users.mjs). The password
// is public on purpose so judges can try each profile in one click.
export const DEMO_PASSWORD = "twiggy-demo-2026";

export const PERSONAS = [
  { email: "veg@twiggy.test", short: "Veg · Bengaluru", label: "Veg, peanut allergy, ₹300 budget · Bengaluru" },
  { email: "jain@twiggy.test", short: "Jain · Mumbai", label: "Jain · Mumbai" },
  { email: "nonveg@twiggy.test", short: "Non-veg · Chennai", label: "Non-veg, shellfish allergy · Chennai" },
  { email: "soy@twiggy.test", short: "Veg, no soy · Delhi", label: "Veg, soy allergy · Delhi" },
] as const;
