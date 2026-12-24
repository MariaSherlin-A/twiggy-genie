// Business rules and guardrails, in one place so every caller (REST, MCP
// tools, the Genie agent) gets the same answers. Pure functions, no I/O.
import type { Allergen, Diet } from "@/lib/profile";

export const SPEED_KMH = 20; // README: travel at 20 km/h, straight line
export const HIGH_VALUE_TOTAL = 2000; // above this, the user must confirm the amount again
export const MAX_QTY_PER_DISH = 20;
export const PREVIEW_TTL_MINUTES = 10;

export type DishFacts = {
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
};

export function dietAllows(diet: Diet, dish: DishFacts): boolean {
  switch (diet) {
    case "jain":
      return dish.jain_friendly && dish.veg_type === "veg";
    case "veg":
      return dish.veg_type === "veg";
    case "egg":
      return dish.veg_type !== "nonveg";
    case "nonveg":
      return true;
  }
}

/** Why this dish is unsafe for the user; empty means safe. */
export function dishProblems(user: { diet: Diet; allergens: Allergen[] }, dish: DishFacts): string[] {
  const problems: string[] = [];
  if (!dietAllows(user.diet, dish)) {
    problems.push(
      user.diet === "jain" ? "not Jain-friendly" : `${dish.veg_type} dish does not fit a ${user.diet} diet`,
    );
  }
  const clash = dish.allergens.filter((a) => (user.allergens as string[]).includes(a));
  if (clash.length) problems.push(`contains ${clash.join(", ")} (your allergen${clash.length > 1 ? "s" : ""})`);
  return problems;
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const travelMinutes = (km: number) => Math.ceil((km / SPEED_KMH) * 60);

/** ETA = prep time + travel time (whole minutes). */
export const etaMinutes = (prepMinutes: number, km: number) => prepMinutes + travelMinutes(km);

export const round1 = (n: number) => Math.round(n * 10) / 10;
