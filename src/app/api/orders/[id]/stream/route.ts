// GET /api/orders/:id/stream: live order status as Server-Sent Events (plan G16).
// id "latest" = the most recent order. Same auth as the rest of the API.
import { currentUser } from "@/lib/auth";
import { CommerceError } from "@/lib/commerce/errors";
import { trackOrder } from "@/lib/commerce/orders";
import { orderEvents, type Tracked } from "@/lib/commerce/order-stream";
import { jsonError } from "@/lib/http";

export const maxDuration = 60;

export async function GET(req: Request, ctx: RouteContext<"/api/orders/[id]/stream">) {
  const user = await currentUser(req);
  if (!user) return jsonError(401, "not logged in: send a session cookie or Authorization: Bearer <token>");
  const { id } = await ctx.params;
  const orderId = id === "latest" ? undefined : id;
  // Check the order exists (and is this user's) before opening the stream.
  try {
    await trackOrder(user, orderId);
  } catch (e) {
    if (e instanceof CommerceError) return Response.json(e.toJSON(), { status: e.status });
    throw e;
  }

  const encoder = new TextEncoder();
  const events = orderEvents(() => trackOrder(user, orderId) as Promise<Tracked>, { signal: req.signal });
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (e) {
        console.error("order stream", e);
        controller.close();
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
