// MCP bearer tokens. The token is shown once; only its SHA-256 hash is stored,
// so a database leak does not leak usable tokens. 256 random bits make a fast
// hash safe here (no need for a slow password hash).
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "@/lib/db";

const PREFIX = "tg_"; // makes tokens easy to spot in logs and secret scanners

// Rule 2.3: tokens stay valid until the end of judging, 28 Feb 2027 (IST).
export const TOKEN_EXPIRES_AT = "2027-02-28T23:59:59+05:30";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueToken(userId: string, label: string | null): Promise<string> {
  const token = PREFIX + randomBytes(32).toString("base64url");
  await sql`INSERT INTO api_tokens (token_hash, user_id, label, expires_at)
            VALUES (${hashToken(token)}, ${userId}, ${label}, ${TOKEN_EXPIRES_AT})`;
  return token;
}

/** User id for a live token, or null. */
export async function tokenUserId(token: string): Promise<string | null> {
  if (!token.startsWith(PREFIX) || token.length > 100) return null;
  const rows = await sql`SELECT user_id FROM api_tokens
                         WHERE token_hash = ${hashToken(token)} AND revoked_at IS NULL
                           AND (expires_at IS NULL OR expires_at > now())`;
  return rows.length ? (rows[0].user_id as string) : null;
}

/** A token's public id: the first 12 hex characters of its hash (not the token). */
const publicId = (hash: string) => hash.slice(0, 12);

export async function listTokens(userId: string) {
  const rows = await sql`SELECT token_hash, label, created_at, expires_at, revoked_at FROM api_tokens
                         WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 50`;
  return rows.map((r) => ({
    id: publicId(r.token_hash as string),
    label: r.label as string | null,
    created_at: new Date(r.created_at).toISOString(),
    expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    revoked: r.revoked_at !== null,
  }));
}

/** Revoke one of the user's own tokens by public id. True if one was revoked. */
export async function revokeToken(userId: string, id: string): Promise<boolean> {
  if (!/^[0-9a-f]{12}$/.test(id)) return false;
  const rows = await sql`UPDATE api_tokens SET revoked_at = now()
                         WHERE user_id = ${userId} AND left(token_hash, 12) = ${id} AND revoked_at IS NULL
                         RETURNING 1`;
  return rows.length > 0;
}
