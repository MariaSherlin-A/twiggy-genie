// Profile vocabulary and input validation, shared by signup, profile edits and
// eval tokens. Unknown allergens are rejected, never ignored: a typo silently
// dropped would switch off the allergen guardrail for that user.
import { z } from "zod";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const DIETS = ["veg", "jain", "egg", "nonveg"] as const;
export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

export type City = (typeof CITIES)[number];
export type Diet = (typeof DIETS)[number];
export type Allergen = (typeof ALLERGENS)[number];

const CITY_ALIASES: Record<string, City> = {
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  "new delhi": "Delhi",
  madras: "Chennai",
  poona: "Pune",
};

const DIET_ALIASES: Record<string, Diet> = {
  vegetarian: "veg",
  "non-veg": "nonveg",
  "non veg": "nonveg",
  "non-vegetarian": "nonveg",
  eggetarian: "egg",
  any: "nonveg",
};

const ALLERGEN_ALIASES: Record<string, Allergen> = {
  milk: "dairy",
  lactose: "dairy",
  wheat: "gluten",
  peanuts: "peanut",
  groundnut: "peanut",
  nuts: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  tree_nuts: "tree_nut",
  eggs: "egg",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  soya: "soy",
};

const key = (s: string) => s.trim().toLowerCase();

const city = z.string().transform((s, ctx) => {
  const k = key(s);
  const hit = CITIES.find((c) => c.toLowerCase() === k) ?? CITY_ALIASES[k];
  if (!hit) {
    ctx.addIssue({ code: "custom", message: `city must be one of ${CITIES.join(", ")}` });
    return z.NEVER;
  }
  return hit;
});

const diet = z.string().transform((s, ctx) => {
  const k = key(s);
  const hit = (DIETS as readonly string[]).includes(k) ? (k as Diet) : DIET_ALIASES[k];
  if (!hit) {
    ctx.addIssue({ code: "custom", message: `diet must be one of ${DIETS.join(", ")}` });
    return z.NEVER;
  }
  return hit;
});

const allergens = z.array(z.string()).max(20).transform((list, ctx) => {
  const out = new Set<Allergen>();
  for (const s of list) {
    const k = key(s);
    const hit = (ALLERGENS as readonly string[]).includes(k) ? (k as Allergen) : ALLERGEN_ALIASES[k];
    if (!hit) {
      ctx.addIssue({ code: "custom", message: `unknown allergen "${s}"; use ${ALLERGENS.join(", ")}` });
      return z.NEVER;
    }
    out.add(hit);
  }
  return [...out];
});

const budget = z.number().int().positive().max(100_000);

// Optional exact location. Without it the user gets their city's centre.
const location = {
  address: z.string().trim().min(3).max(300).optional(),
  lat: z.number().min(6).max(38).optional(), // India's bounding box
  lng: z.number().min(68).max(98).optional(),
};

export const signupInput = z
  .object({
    email: z.email().transform((e) => e.toLowerCase()),
    password: z.string().min(8).max(200),
    name: z.string().trim().min(1).max(100).optional(),
    city,
    diet: diet.default("nonveg"),
    allergens: allergens.default([]),
    budget: budget.optional(),
    ...location,
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), "give both lat and lng, or neither");

export const loginInput = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().min(1).max(200),
});

export const profileUpdateInput = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    city: city.optional(),
    diet: diet.optional(),
    allergens: allergens.optional(),
    budget: budget.nullable().optional(), // null clears it
    ...location,
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), "give both lat and lng, or neither");

// Eval profiles look like the intents' profile: { diet, allergens, city, budget? }.
export const evalProfileInput = z.object({
  city,
  diet: diet.default("nonveg"),
  allergens: allergens.default([]),
  budget: z.number().positive().max(100_000).transform(Math.round).optional(),
  name: z.string().trim().max(100).optional(),
});
