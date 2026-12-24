// Small helpers for JSON route handlers.
import type { z } from "zod";

export const jsonError = (status: number, error: string, details?: unknown) =>
  Response.json(details === undefined ? { error } : { error, details }, { status });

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
