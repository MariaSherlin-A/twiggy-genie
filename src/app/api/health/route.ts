// Health check: uptime monitors call this to know the app is alive.
// Later goals add a database check and an AI-model check here.
import { connection } from "next/server";

export async function GET() {
  await connection(); // always run at request time, never cached at build
  return Response.json({
    ok: true,
    service: "twiggy-genie",
    time: new Date().toISOString(),
  });
}
