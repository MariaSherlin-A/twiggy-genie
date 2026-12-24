// Small helpers for JSON route handlers.
import type { z } from "zod";

// Same shape as tool refusals (rule 4.2), so every client reads one format.
export const jsonError = (status: number, message: string, details?: unknown) =>
  Response.json(
    { ok: false, code: status === 401 ? "unauthorized" : status === 400 ? "invalid_input" : "error", message, ...(details === undefined ? {} : { details }) },
    { status },
  );

/** Parse and validate a JSON body. Returns the data, or a 400 Response. */
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S> | Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return jsonError(400, "body must be JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(
      400,
      "invalid input",
      parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return parsed.data;
}
