// Fixed-window rate limits kept in Postgres, so they hold across serverless
// instances (plan G18: protect the free AI quota and the database from one
// person or bot). Fails open: if the counter can't be read, the request goes
// through rather than taking the app down. RATE_LIMITS=off disables it for
// local eval runs.
import "server-only";
import { sql } from "@/lib/db";

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local").slice(0, 64);
}

/** Rules are [key, limit, windowSeconds]. Counts this call against each; returns the key of a rule now over its limit, or null. */
export async function limited(rules: [key: string, limit: number, windowSeconds: number][]): Promise<string | null> {
  if (process.env.RATE_LIMITS === "off" || rules.length === 0) return null;
  try {
    const results = await sql.transaction(
      rules.map(
        ([key, , win]) => sql`
          INSERT INTO rate_limits (key, window_start, count)
          VALUES (${key}, to_timestamp(floor(extract(epoch FROM now()) / ${win}) * ${win}), 1)
          ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
          RETURNING count`,
      ),
    );
    for (let i = 0; i < rules.length; i++) {
      const count = Number((results[i] as { count: number }[])[0]?.count ?? 0);
      if (count > rules[i][1]) return rules[i][0];
    }
    return null;
  } catch (e) {
    console.error("rate limit check failed (allowing request)", e);
    return null;
  }
}
