// Health check: uptime monitors call this to know the app is alive.
// Reports database reachability and catalogue size; an AI-model check comes later.
import { connection } from "next/server";
import { sql } from "@/lib/db";

export async function GET() {
  await connection(); // always run at request time, never cached at build

  let db: { ok: boolean; restaurants?: number; dishes?: number };
  try {
    const [row] = await sql`SELECT (SELECT count(*) FROM restaurants)::int AS restaurants,
                                   (SELECT count(*) FROM dishes)::int AS dishes`;
    db = { ok: true, restaurants: row.restaurants, dishes: row.dishes };
  } catch {
    db = { ok: false }; // never echo the error: it can contain the connection host
  }

  return Response.json(
    { ok: db.ok, service: "twiggy-genie", time: new Date().toISOString(), db },
    { status: db.ok ? 200 : 503 },
  );
}
