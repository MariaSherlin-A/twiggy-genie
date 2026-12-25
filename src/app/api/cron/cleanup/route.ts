// GET /api/cron/cleanup: daily housekeeping (plan G18), run by Vercel Cron.
// Vercel sends "Authorization: Bearer $CRON_SECRET"; anything else gets 401.
//  - test users (eval tokens and demo-person copies) older than 48 h, with
//    their carts, previews and orders (ON DELETE CASCADE). A test user who
//    made their own token on /connect (for Claude Desktop, say) is kept while
//    that token is valid, so a judge's assistant keeps working.
//  - rate-limit windows older than 2 days, unused previews expired a day ago.
import { sql } from "@/lib/db";
import { jsonError } from "@/lib/http";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return jsonError(503, "cleanup is not configured");
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return jsonError(401, "not allowed");

  const [users, limits, previews] = await sql.transaction([
    sql`DELETE FROM users u
        WHERE u.is_eval AND u.created_at < now() - interval '48 hours'
          AND NOT EXISTS (
            SELECT 1 FROM api_tokens t
            WHERE t.user_id = u.id AND t.label IS DISTINCT FROM 'eval'
              AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now()))
        RETURNING u.id`,
    sql`DELETE FROM rate_limits WHERE window_start < now() - interval '2 days' RETURNING key`,
    sql`DELETE FROM order_previews p
        WHERE p.used_at IS NULL AND p.expires_at < now() - interval '1 day'
          AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.preview_id = p.id)
        RETURNING p.id`,
  ]);
  const result = { ok: true, deleted: { test_users: users.length, rate_limit_windows: limits.length, expired_previews: previews.length } };
  console.log("cleanup", JSON.stringify(result));
  return Response.json(result);
}
