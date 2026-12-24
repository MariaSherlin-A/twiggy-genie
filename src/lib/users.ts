// User records. Never return password_hash outside this file.
import "server-only";
import { sql } from "@/lib/db";
import type { Allergen, City, Diet } from "@/lib/profile";

export type User = {
  id: string;
  email: string | null;
  name: string | null;
  diet: Diet;
  allergens: Allergen[];
  budget: number | null; // rupees per order; over it is a warning
  city: City;
  address: string;
  lat: number;
  lng: number;
};

const PUBLIC_COLS = "id, email, name, diet, allergens, budget, city, address, lat, lng";

/** Default delivery point: the mean of the city's restaurant coordinates. */
export async function cityCentre(city: City): Promise<{ lat: number; lng: number }> {
  const [row] = await sql`SELECT avg(lat)::float8 AS lat, avg(lng)::float8 AS lng
                          FROM restaurants WHERE city = ${city}`;
  if (row?.lat == null) throw new Error(`no restaurants seeded for ${city}`);
  return { lat: row.lat, lng: row.lng };
}

async function resolveLocation(city: City, address?: string, lat?: number, lng?: number) {
  const point = lat !== undefined && lng !== undefined ? { lat, lng } : await cityCentre(city);
  return { address: address ?? `City centre, ${city}`, ...point };
}

export async function createUser(input: {
  email: string | null;
  passwordHash: string | null;
  name?: string;
  city: City;
  diet: Diet;
  allergens: Allergen[];
  budget?: number;
  isEval?: boolean;
  address?: string;
  lat?: number;
  lng?: number;
}): Promise<User | null> {
  const loc = await resolveLocation(input.city, input.address, input.lat, input.lng);
  const rows = await sql.query(
    `INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng, budget, is_eval)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (email) DO NOTHING
     RETURNING ${PUBLIC_COLS}`,
    [input.email, input.passwordHash, input.name ?? null, input.diet, input.allergens, input.city, loc.address, loc.lat, loc.lng, input.budget ?? null, input.isEval ?? false],
  );
  return (rows[0] as User) ?? null; // null = email already taken
}

export async function getUser(id: string): Promise<User | null> {
  const rows = await sql.query(`SELECT ${PUBLIC_COLS} FROM users WHERE id = $1`, [id]);
  return (rows[0] as User) ?? null;
}

export async function getLogin(email: string) {
  const rows = await sql`SELECT id, password_hash FROM users WHERE email = ${email}`;
  return (rows[0] as { id: string; password_hash: string | null }) ?? null;
}

export async function updateProfile(
  user: User,
  patch: { name?: string; city?: City; diet?: Diet; allergens?: Allergen[]; budget?: number | null; address?: string; lat?: number; lng?: number },
): Promise<User> {
  const city = patch.city ?? user.city;
  const cityChanged = city !== user.city;
  const hasPoint = patch.lat !== undefined && patch.lng !== undefined;

  // Moving city without a new location resets to the new city's centre, so a
  // user never keeps a delivery point hundreds of km from their restaurants.
  let loc = { address: user.address, lat: user.lat, lng: user.lng };
  if (cityChanged || hasPoint || patch.address !== undefined) {
    loc = hasPoint || !cityChanged
      ? { address: patch.address ?? user.address, lat: patch.lat ?? user.lat, lng: patch.lng ?? user.lng }
      : await resolveLocation(city, patch.address);
  }

  const rows = await sql.query(
    `UPDATE users SET name = $2, city = $3, diet = $4, allergens = $5, address = $6, lat = $7, lng = $8, budget = $9
     WHERE id = $1 RETURNING ${PUBLIC_COLS}`,
    [user.id, patch.name ?? user.name, city, patch.diet ?? user.diet, patch.allergens ?? user.allergens, loc.address, loc.lat, loc.lng,
     patch.budget === undefined ? user.budget : patch.budget],
  );
  return rows[0] as User;
}
