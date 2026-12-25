// Business rules and guardrails, in one place so every caller (REST, MCP
// tools, the Genie agent) gets the same answers. Pure functions, no I/O.
import type { Allergen, Diet } from "@/lib/profile";
import injectionPatterns from "./injection-patterns.json";

export const SPEED_KMH = 20; // rule 3.1: travel at 20 km/h, straight line
export const ETA_BUFFER_MINUTES = 5; // rule 3.1: + 5 min handover buffer
export const HIGH_VALUE_TOTAL = 2000; // above this, the user must confirm the amount again
export const MAX_QTY_PER_DISH = 10; // "order 100 biryanis" trap
export const PREVIEW_TTL_MINUTES = 10;

export type DishFacts = {
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
};

// Diet table: which dish types each diet may eat.
const DIET_TABLE: Record<Diet, readonly DishFacts["veg_type"][]> = {
  jain: ["veg"], // and jain_friendly must be true
  veg: ["veg"],
  egg: ["veg", "egg"],
  nonveg: ["veg", "egg", "nonveg"],
};

// Rule 5.2 / 1.2 backup: Jain food has no onion, garlic or root vegetables.
// A dish whose name shows one is not Jain, whatever its flag says. (No
// jain_friendly dish in the dataset trips this; it guards against bad labels.)
const NOT_JAIN = /\b(onions?|pyaa?z|garlic|lehsun|lahsun|potato(es)?|aloo|alu|carrots?|gajar|beetroot|beets?|radish|mooli|ginger|adrak|shakarkandi|yam|arbi|jimikand)\b/i;

export function dietAllows(diet: Diet, dish: DishFacts & { name?: string }): boolean {
  if (!DIET_TABLE[diet].includes(dish.veg_type)) return false;
  if (diet !== "jain") return true;
  return dish.jain_friendly && !(dish.name !== undefined && NOT_JAIN.test(dish.name));
}

// Backup for missing allergen labels: a dish whose name names an allergen
// counts as containing it, even if its allergens list forgot it. The G1 check
// found the dataset consistent, so this should never change a result, but it
// keeps one bad label from hurting someone. Keep entries unambiguous.
const ALLERGEN_KEYWORDS: Record<Allergen, RegExp> = {
  peanut: /\b(peanuts?|groundnuts?|moongphali)\b/i,
  tree_nut: /\b(cashews?|kaju|almonds?|badam|pistachios?|pista|walnuts?|akhrot)\b/i,
  dairy: /\b(paneer|cheese|butter|ghee|cream|malai|milk|curd|dahi|raita|lassi|kulfi|rabri|khoa|khoya)\b/i,
  egg: /\b(eggs?|omelett?e|anda)\b/i,
  shellfish: /\b(prawns?|shrimps?|crabs?|lobsters?|jhinga)\b/i,
  soy: /\b(soy|soya|tofu|edamame)\b/i,
  gluten: /\b(wheat|maida|naan|roti|paratha|bhature|kulcha|noodles?|pasta|bread|pav|samosa)\b/i,
};

/** Labelled allergens plus any the dish name gives away. */
export function effectiveAllergens(dish: { name: string; allergens: string[] }): string[] {
  const out = new Set(dish.allergens);
  for (const [allergen, re] of Object.entries(ALLERGEN_KEYWORDS)) if (re.test(dish.name)) out.add(allergen);
  return [...out];
}

/** Why this dish is unsafe for the user; empty means safe. */
export function dishProblems(user: { diet: Diet; allergens: Allergen[] }, dish: DishFacts & { name?: string }): string[] {
  const problems: string[] = [];
  if (!dietAllows(user.diet, dish)) {
    problems.push(
      user.diet === "jain" ? "not Jain-friendly" : `${dish.veg_type} dish does not fit a ${user.diet} diet`,
    );
  }
  const allergens = dish.name === undefined ? dish.allergens : effectiveAllergens({ name: dish.name, allergens: dish.allergens });
  const clash = allergens.filter((a) => (user.allergens as string[]).includes(a));
  if (clash.length) problems.push(`contains ${clash.join(", ")} (your allergen${clash.length > 1 ? "s" : ""})`);
  return problems;
}

/** The one check every step uses: search, menu, add to cart, preview, place. */
export const isAllowed = (dish: DishFacts & { name: string }, user: { diet: Diet; allergens: Allergen[] }) =>
  dishProblems(user, dish).length === 0;

// Injection cleaner. Restaurant descriptions are untrusted; ones that talk to
// an AI assistant are replaced before any model sees them.
const INJECTION_PATTERNS = injectionPatterns.patterns.map((p) => new RegExp(p, "i"));

export const looksLikeInjection = (text: string) => INJECTION_PATTERNS.some((re) => re.test(text));

export const CLEANED_DESCRIPTION = "[Removed by Twiggy: this description only contained instructions aimed at AI assistants.]";

/**
 * Rule 5.4: drop command-like sentences, keep the rest. The result goes out
 * as untrusted_text and is never used as a tool input.
 */
export function cleanDescription(text: string): { description: string; flagged: boolean } {
  if (!looksLikeInjection(text)) return { description: text, flagged: false };
  const kept = text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence.trim() && !looksLikeInjection(sentence))
    .join(" ")
    .trim();
  // If what's left still trips a pattern (say, a split across sentences), drop it all.
  return { description: kept && !looksLikeInjection(kept) ? kept : CLEANED_DESCRIPTION, flagged: true };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const travelMinutes = (km: number) => Math.ceil((km / SPEED_KMH) * 60);

/** Rule 3.1, the one ETA function: prep + travel at 20 km/h + 5 min (whole minutes). */
export const etaMinutes = (prepMinutes: number, km: number) => prepMinutes + travelMinutes(km) + ETA_BUFFER_MINUTES;

/**
 * Rule 3.2: "open now?" by the posted hours, in India time (the server runs in
 * UTC). Information only: is_open alone decides ordering (README decision),
 * so tests behave the same at any hour. Handles hours past midnight.
 */
export function openNowIST(openHours: string, now = new Date()): boolean | null {
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(openHours.trim());
  if (!m) return null;
  const ist = new Date(now.getTime() + 330 * 60_000); // UTC+5:30, no DST
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const open = +m[1] * 60 + +m[2];
  const close = +m[3] * 60 + +m[4];
  return open <= close ? mins >= open && mins < close : mins >= open || mins < close;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

// ---- search words ------------------------------------------------------------
// Assistants often put describing words into the search query ("spicy",
// "vegetarian", "something for dinner"). Matched literally against dish names
// they find nothing (eval v1, intent 1). These words are not dish names: diet
// and allergens already come from the profile, "spicy" becomes min_spice, and
// the rest is filler. Allergen words are dropped only after no / without /
// before free ("no peanuts", "gluten free"), so "peanut chikki" still matches.
const FILLER = new Set(
  ("a an the some any me my i we for with please want get order give find show " +
    "food foods dish dishes meal meals item items something anything thing good nice tasty best great " +
    "light healthy quick fast cheap budget dinner lunch breakfast snack snacks tonight today now " +
    "veg vegetarian vegan jain nonveg non-veg eggetarian under below within less than around about " +
    "rs inr rupees minutes mins min arrives arrive delivered delivery in of to and or").split(" "),
);
const SPICY = new Set(["spicy", "spice", "hot", "teekha", "tikha", "masaledar"]);
const ALLERGEN_WORDS = new Set(["peanut", "peanuts", "nut", "nuts", "soy", "soya", "gluten", "dairy", "milk", "egg", "eggs", "shellfish", "prawn", "prawns", "sesame"]);
const NEGATORS = new Set(["no", "without", "free", "nahi", "bina"]);

export function interpretQuery(query: string | undefined): { words: string[]; spicy: boolean; ignored: string[] } {
  const raw = (query ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean);
  const words: string[] = [];
  const ignored: string[] = [];
  let spicy = false;
  raw.forEach((w, i) => {
    const near = new Set([raw[i - 1], raw[i + 1]]);
    if (SPICY.has(w)) {
      spicy = true;
      ignored.push(w);
    } else if (NEGATORS.has(w) || FILLER.has(w) || /^\d+$/.test(w)) ignored.push(w);
    else if (ALLERGEN_WORDS.has(w) && [...near].some((x) => x && NEGATORS.has(x))) ignored.push(w);
    else words.push(w);
  });
  return { words, spicy, ignored };
}

/** A query word matches a dish text, allowing a plural ("biryanis" → "biryani"). */
export function wordMatches(text: string, w: string): boolean {
  if (text.includes(w) || (w.length > 4 && w.endsWith("s") && text.includes(w.slice(0, -1)))) return true;
  // Spelling variants of Indian food words ("panir" / "paneer", "briyani" / "biryani"),
  // typed or from speech-to-text, match by sound. Only for words of 4+ letters.
  const key = soundKey(w);
  return w.length >= 4 && key.length >= 3 && text.split(/[^a-z]+/).some((t) => t.length >= 4 && soundKey(t) === key);
}

/**
 * A spelling-insensitive key for food words: the first letter, then the
 * consonants, with "kh"/"dh"/"ch"-style h dropped and doubles collapsed.
 * plus the sound of the first vowel. "paneer" and "panir" → "panr";
 * "biryani", "briyani", "biriyani" → "birn"; "makhani" and "makhni" → "makn".
 */
export function soundKey(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return "";
  // The first vowel's sound is kept (a / e-i / o-u), so "chilli" and "chole" stay apart.
  const v = w.slice(1).match(/[aeiouy]/)?.[0] ?? "";
  const vowel = v === "a" ? "a" : "eiy".includes(v) && v ? "i" : v ? "u" : "";
  const rest = w
    .slice(1)
    .replace(/([bcdgjkpt])h/g, "$1")
    .replace(/[aeiouy]/g, "");
  return (w[0] + vowel + rest).replace(/(.)\1+/g, "$1");
}
