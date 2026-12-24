// POST /api/auth/logout: clears the session cookie.
import { clearSession } from "@/lib/session";

export async function POST() {
  await clearSession();
  return new Response(null, { status: 204 });
}
