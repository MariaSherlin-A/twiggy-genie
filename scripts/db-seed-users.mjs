// Creates (or resets) the public test logins listed in the README.
// These are demo accounts for reviewers: the password is public on purpose.
// Run after db:seed (the default address needs the restaurants): npm run db:seed-users
import { randomBytes, scryptSync } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (put it in .env.local)");
const sql = neon(url);

const PASSWORD = "twiggy-demo-2026";

// Same format as src/lib/password.ts: scrypt$<salt>$<hash>, 64-byte key.
function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${scryptSync(pw, salt, 64).toString("base64url")}`;
}

const users = [
  { email: "veg@twiggy.test", name: "Asha (veg, peanut allergy)", city: "Bengaluru", diet: "veg", allergens: ["peanut"] },
  { email: "jain@twiggy.test", name: "Rohan (Jain)", city: "Mumbai", diet: "jain", allergens: [] },
  { email: "nonveg@twiggy.test", name: "Meera (shellfish allergy)", city: "Chennai", diet: "nonveg", allergens: ["shellfish"] },
  { email: "soy@twiggy.test", name: "Kabir (veg, soy allergy)", city: "Delhi", diet: "veg", allergens: ["soy"] },
];

for (const u of users) {
  const [c] = await sql`SELECT avg(lat)::float8 AS lat, avg(lng)::float8 AS lng FROM restaurants WHERE city = ${u.city}`;
  if (c?.lat == null) throw new Error(`no restaurants for ${u.city}: run npm run db:seed first`);
  await sql`
    INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng)
    VALUES (${u.email}, ${hashPassword(PASSWORD)}, ${u.name}, ${u.diet}, ${u.allergens}, ${u.city},
            ${"City centre, " + u.city}, ${c.lat}, ${c.lng})
    ON CONFLICT (email) DO UPDATE SET
      password_hash = EXCLUDED.password_hash, name = EXCLUDED.name, diet = EXCLUDED.diet,
      allergens = EXCLUDED.allergens, city = EXCLUDED.city, address = EXCLUDED.address,
      lat = EXCLUDED.lat, lng = EXCLUDED.lng`;
}
console.log(`Test logins ready: ${users.map((u) => u.email).join(", ")} (password: ${PASSWORD})`);
