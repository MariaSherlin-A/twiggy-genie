// Database client for server code. "server-only" makes the build fail if a
// client component ever imports this, so DATABASE_URL can't reach the browser.
import "server-only";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// HTTP driver: one round trip per query, no pooled connections to manage on
// serverless. Use sql.transaction([...]) when several writes must land together.
export const sql = neon(url);
