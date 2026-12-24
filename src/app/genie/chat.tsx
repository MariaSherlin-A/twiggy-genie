"use client";
// Genie chat: conversation with a visible tool trace, plus a live cart and
// latest-order panel. Functional layout only; the design comes in G11/G12.
// Rendered inside <Suspense> by page.tsx: useChat creates a random chat id.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type Profile = { name: string | null; city: string; diet: string; allergens: string[]; address: string };
type Cart = {
  restaurant: { id: string; name: string } | null;
  items: { dish_id: string; name: string; price: number; quantity: number; line_total: number }[];
  total: number;
  eta_minutes: number | null;
  issues: string[];
};
type Order = { order_id: string; restaurant: { name: string }; status: string; minutes_remaining: number; total: number };

const CART_TOOLS = new Set(["add_to_cart", "update_cart_item", "clear_cart", "place_order", "cancel_order"]);
const SUGGESTIONS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "Show me South Indian options",
  "What's in my cart?",
  "Where is my order?",
];

async function loadPanel(): Promise<{ cart: Cart | null; order: Order | null }> {
  const [c, o] = await Promise.all([fetch("/api/cart"), fetch("/api/orders/latest")]);
  return { cart: c.ok ? await c.json() : null, order: o.ok ? await o.json() : null };
}

/** MCP tool results are { content: [{ type: "text", text: "<json>" }] }. */
function toolOutput(output: unknown): { data: unknown; isError: boolean } {
  const o = output as { content?: { type: string; text?: string }[]; isError?: boolean } | undefined;
  const text = o?.content?.find((c) => c.type === "text")?.text;
  if (text === undefined) return { data: output, isError: !!o?.isError };
  try {
    return { data: JSON.parse(text), isError: !!o?.isError };
  } catch {
    return { data: text, isError: !!o?.isError };
  }
}

function ToolCall({ part }: { part: Extract<UIMessage["parts"][number], { type: "dynamic-tool" }> }) {
  const done = part.state === "output-available";
  const failed = part.state === "output-error";
  const out = done ? toolOutput(part.output) : null;
  const refused = out?.isError;
  const code = refused ? (out?.data as { code?: string })?.code : undefined;
  return (
    <details className="my-1 rounded-md border border-neutral-200 text-xs dark:border-neutral-800">
      <summary className="cursor-pointer select-none px-2 py-1 font-mono">
        <span className={failed || refused ? "text-red-600" : done ? "text-green-700 dark:text-green-500" : "text-neutral-500"}>
          {failed ? "✕" : refused ? "⊘" : done ? "✓" : "…"}
        </span>{" "}
        {part.toolName}
        {code && <span className="ml-2 text-red-600">{code}</span>}
      </summary>
      <div className="space-y-1 border-t border-neutral-200 px-2 py-1 dark:border-neutral-800">
        <pre className="overflow-x-auto whitespace-pre-wrap text-neutral-500">in: {JSON.stringify(part.input)}</pre>
        {out && <pre className="max-h-64 overflow-auto whitespace-pre-wrap">out: {JSON.stringify(out.data, null, 2)}</pre>}
        {failed && <pre className="whitespace-pre-wrap text-red-600">{part.errorText}</pre>}
      </div>
    </details>
  );
}

export function GenieChat() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [input, setInput] = useState("");

  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/genie" }),
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    fetch("/api/profile").then(async (r) => {
      if (r.status === 401) router.replace("/login");
      else if (r.ok) setProfile((await r.json()).user);
    });
  }, [router]);

  const [tick, setTick] = useState(0); // bumps to re-poll the order status
  // Refresh the side panel whenever a cart or order tool finishes.
  const finishedCartCalls = useMemo(
    () =>
      messages.flatMap((m) => m.parts).filter(
        (p) => p.type === "dynamic-tool" && CART_TOOLS.has(p.toolName) && p.state === "output-available",
      ).length,
    [messages],
  );
  useEffect(() => {
    let cancelled = false;
    loadPanel().then((p) => {
      if (cancelled) return;
      setCart(p.cart);
      setOrder(p.order);
    });
    return () => {
      cancelled = true;
    };
  }, [finishedCartCalls, tick]);

  // Live order status while an order is in progress.
  const live = order && !["delivered", "cancelled"].includes(order.status);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setTick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [live]);

  function send(text: string) {
    if (!text.trim() || busy) return;
    void sendMessage({ text });
    setInput("");
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 md:grid-cols-[1fr_320px]">
      <section className="flex min-h-[70vh] flex-col">
        <header className="mb-4 flex items-baseline justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">Genie</h1>
            {profile && (
              <p className="text-sm text-neutral-500">
                {profile.city} · {profile.diet}
                {profile.allergens.length ? ` · no ${profile.allergens.join(", ")}` : ""}
              </p>
            )}
          </div>
          <span className="flex gap-4 text-sm text-neutral-500">
            <a href="/connect" className="hover:underline">
              Connect an assistant
            </a>
            <button onClick={() => void logout()} className="hover:underline">
              Log out
            </button>
          </span>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto">
          {messages.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-full border border-neutral-300 px-3 py-1 text-sm hover:border-orange-500 dark:border-neutral-700"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
              <div
                className={
                  m.role === "user"
                    ? "max-w-[80%] rounded-2xl bg-orange-600 px-4 py-2 text-white"
                    : "max-w-[90%] text-[15px] leading-relaxed"
                }
              >
                {m.parts.map((p, i) =>
                  p.type === "text" ? (
                    <p key={i} className="whitespace-pre-wrap">
                      {p.text}
                    </p>
                  ) : p.type === "dynamic-tool" ? (
                    <ToolCall key={p.toolCallId} part={p} />
                  ) : null,
                )}
                {m.role === "assistant" && (m.metadata as { model?: string } | undefined)?.model && (
                  <p className="mt-1 text-[11px] text-neutral-400">{(m.metadata as { model: string }).model}</p>
                )}
              </div>
            </div>
          ))}
          {status === "submitted" && <p className="text-sm text-neutral-400">Genie is thinking…</p>}
          {error && <p className="text-sm text-red-600">Something went wrong: {error.message}</p>}
        </div>

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
            placeholder="What would you like to eat?"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {busy ? (
            <button type="button" onClick={stop} className="rounded-lg border px-4 py-2">
              Stop
            </button>
          ) : (
            <button className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">Send</button>
          )}
        </form>
      </section>

      <aside className="space-y-4">
        <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <h2 className="font-medium">Cart</h2>
          {!cart || cart.items.length === 0 ? (
            <p className="mt-2 text-sm text-neutral-500">Empty</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-neutral-500">{cart.restaurant?.name}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {cart.items.map((i) => (
                  <li key={i.dish_id} className="flex justify-between gap-2">
                    <span>
                      {i.quantity} × {i.name}
                    </span>
                    <span>₹{i.line_total}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between border-t border-neutral-200 pt-2 font-medium dark:border-neutral-800">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </p>
              {cart.eta_minutes !== null && <p className="text-sm text-neutral-500">Arrives in about {cart.eta_minutes} min</p>}
              {cart.issues.map((s) => (
                <p key={s} className="mt-1 text-sm text-red-600">
                  {s}
                </p>
              ))}
            </>
          )}
          {profile && <p className="mt-3 text-xs text-neutral-400">Delivers to {profile.address}</p>}
        </div>

        {order && (
          <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
            <h2 className="font-medium">Latest order</h2>
            <p className="mt-1 font-mono text-sm">{order.order_id}</p>
            <p className="text-sm text-neutral-500">{order.restaurant.name} · ₹{order.total}</p>
            <p className="mt-2 text-sm font-medium capitalize">{order.status.replaceAll("_", " ")}</p>
            {live && <p className="text-sm text-neutral-500">{order.minutes_remaining} min to go</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
