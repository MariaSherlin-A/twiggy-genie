// Read-only catalogue (restaurants + dishes). It only changes when db:seed
// runs, so it is loaded whole (~3k rows) and kept in memory for a few minutes.
import "server-only";
import { sql } from "@/lib/db";
import type { City } from "@/lib/profile";

export type Restaurant = {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  description: string; // UNTRUSTED text from the dataset
  has_injection: boolean; // set by the seed (rule 1.4)
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};

export type Dish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

type Catalogue = {
  restaurants: Map<string, Restaurant>;
  dishes: Map<string, Dish>;
  dishesByRestaurant: Map<string, Dish[]>;
};

const TTL_MS = 5 * 60 * 1000;
let cached: { at: number; data: Promise<Catalogue> } | undefined;

async function load(): Promise<Catalogue> {
  const [rs, ds] = await Promise.all([
    sql`SELECT id, name, city, cuisine, description, lat, lng, rating::float8 AS rating,
               open_hours, is_open, price_band, has_injection FROM restaurants ORDER BY id`,
    sql`SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens,
               price, prep_minutes, rating::float8 AS rating FROM dishes ORDER BY id`,
  ]);
  const restaurants = new Map((rs as Restaurant[]).map((r) => [r.id, r]));
  const dishes = new Map((ds as Dish[]).map((d) => [d.id, d]));
  const dishesByRestaurant = new Map<string, Dish[]>();
  for (const d of dishes.values()) {
    const list = dishesByRestaurant.get(d.restaurant_id) ?? [];
    list.push(d);
    dishesByRestaurant.set(d.restaurant_id, list);
  }
  return { restaurants, dishes, dishesByRestaurant };
}

export function catalogue(): Promise<Catalogue> {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const data = load();
    data.catch(() => (cached = undefined)); // don't keep a failed load
    cached = { at: Date.now(), data };
  }
  return cached.data;
}

/** Normalise ids so "r1", "R001" and " r001 " all work. */
export function normaliseId(raw: string, prefix: "R" | "D"): string {
  const s = raw.trim().toUpperCase();
  const m = new RegExp(`^${prefix}?0*(\\d{1,4})$`).exec(s);
  if (!m) return s;
  return prefix + m[1].padStart(prefix === "R" ? 3 : 4, "0");
}
