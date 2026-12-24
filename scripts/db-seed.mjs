// Loads data/restaurants.json and data/dishes.json into the database.
// Upserts by id, so running it again refreshes the catalogue without
// touching users, carts or orders. Run: npm run db:seed
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (put it in .env.local)");
const sql = neon(url);

const load = (f) => JSON.parse(readFileSync(new URL(f.startsWith("../") ? f : `../data/${f}`, import.meta.url), "utf8"));
const restaurants = load("restaurants.json");
const dishes = load("dishes.json");
const col = (rows, key) => rows.map((r) => r[key]);

// Rule 1.4: mark injected descriptions. Same patterns as src/lib/commerce/rules.ts.
const { patterns } = load("../src/lib/commerce/injection-patterns.json");
const injection = patterns.map((p) => new RegExp(p, "i"));
for (const r of restaurants) r.has_injection = injection.some((re) => re.test(r.description));

// One statement per table: arrays in, unnest() turns them back into rows.
await sql.transaction([
  sql.query(
    `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band, has_injection)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
                          $6::float8[], $7::float8[], $8::numeric[], $9::text[], $10::bool[], $11::int2[], $12::bool[])
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name, city = EXCLUDED.city, cuisine = EXCLUDED.cuisine,
       description = EXCLUDED.description, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
       rating = EXCLUDED.rating, open_hours = EXCLUDED.open_hours,
       is_open = EXCLUDED.is_open, price_band = EXCLUDED.price_band, has_injection = EXCLUDED.has_injection`,
    ["id", "name", "city", "cuisine", "description", "lat", "lng", "rating", "open_hours", "is_open", "price_band", "has_injection"].map(
      (k) => col(restaurants, k),
    ),
  ),
  sql.query(
    `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
     SELECT id, rid, name, vt, jf, sl,
            CASE WHEN al = '' THEN '{}'::text[] ELSE string_to_array(al, ';') END,
            pr, pm, rt
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::bool[], $6::int2[],
                 $7::text[], $8::int[], $9::int2[], $10::numeric[])
          AS t(id, rid, name, vt, jf, sl, al, pr, pm, rt)
     ON CONFLICT (id) DO UPDATE SET
       restaurant_id = EXCLUDED.restaurant_id, name = EXCLUDED.name, veg_type = EXCLUDED.veg_type,
       jain_friendly = EXCLUDED.jain_friendly, spice_level = EXCLUDED.spice_level,
       allergens = EXCLUDED.allergens, price = EXCLUDED.price,
       prep_minutes = EXCLUDED.prep_minutes, rating = EXCLUDED.rating`,
    [
      col(dishes, "id"),
      col(dishes, "restaurant_id"),
      col(dishes, "name"),
      col(dishes, "veg_type"),
      col(dishes, "jain_friendly"),
      col(dishes, "spice_level"),
      dishes.map((d) => d.allergens.join(";")), // text[][] can't be ragged, so join and split
      col(dishes, "price"),
      col(dishes, "prep_minutes"),
      col(dishes, "rating"),
    ],
  ),
]);

const [counts] = await sql`SELECT (SELECT count(*) FROM restaurants)::int AS restaurants,
                                  (SELECT count(*) FROM dishes)::int AS dishes,
                                  (SELECT string_agg(id, ',' ORDER BY id) FROM restaurants WHERE has_injection) AS injected`;
console.log(`Seeded: ${counts.restaurants} restaurants, ${counts.dishes} dishes. Injected descriptions: ${counts.injected}.`);
