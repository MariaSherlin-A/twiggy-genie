"use client";
// Genie chat (plan G12, Night market design): streaming conversation with
// tool-call cards, an order preview card with a yes button, a live cart and
// order panel, demo-person switching and friendly errors.
// Rendered inside <Suspense> by page.tsx: useChat creates a random chat id.
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentPreviewId } from "@/lib/genie/turn";
import { ChoicePicker, PlacedCard, PreviewCard, RichText, SafetyBadge, Spinner, ToolCard, toolOutput } from "./parts";
import type { Choices } from "@/lib/genie/choices";
import { SidePanel, type Cart, type Order, type Profile } from "./panel";
import { SpeakToggle, VoiceButton, speak, useSpeakSetting } from "./voice";
import { mealNow } from "@/lib/genie/meal";

const CART_TOOLS = new Set(["add_to_cart", "update_cart_item", "clear_cart", "place_order", "cancel_order"]);

function suggestions(p: Profile | null, weatherIdea: string | null): string[] {
  if (!p) return [];
  const budget = p.budget ? ` under ₹${p.budget}` : " under ₹300";
  const { idea } = mealNow();
  // Plan G16: memory. Offer their usual first when it can be reordered.
  const usual = p.usual?.can_reorder ? [`${p.usual.kind === "usual" ? "My usual" : "Same as last time"} from ${p.usual.restaurant.name}`] : [];
  return [
    ...usual,
    // Plan G17: the weather where they are, when it calls for something (rain, heat, cold).
    ...(weatherIdea ? [weatherIdea] : []),
    idea + budget,
    p.diet === "jain" ? "A Jain-friendly thali" : "Best rated biryani near me",
    "What's in my cart?",
    "Where is my order?",
  ];
}

/** The chat route answers errors as JSON { message }; turn them into plain words. */
function friendly(err: Error): { text: string; retry: boolean } {
  let msg = err.message;
  try {
    msg = (JSON.parse(err.message) as { message?: string }).message ?? msg;
  } catch {
    /* not JSON */
  }
  if (/not configured|API key/i.test(msg))
    return { text: "Genie's AI model isn't switched on for this server yet. You can still order through Claude Desktop or Cursor from the Connect page.", retry: false };
  if (/too long/i.test(msg)) return { text: "This chat has got long. Start a new chat to keep going.", retry: false };
  if (/today's allowance/i.test(msg))
    return { text: "Genie's free AI plan has used today's allowance; it refills through the day. Your cart is saved, and the shop still works meanwhile: the cart panel here, or ordering through Claude Desktop or Cursor from the Connect page (no AI allowance needed).", retry: true };
  if (/busy|too many/i.test(msg)) return { text: "Genie is busy right now. Please try again in a few minutes; your cart is saved.", retry: true };
  if (/fetch|network|Failed to/i.test(msg)) return { text: "Couldn't reach Twiggy. Check your connection and try again.", retry: true };
  return { text: "Genie couldn't finish that reply. Your cart is unchanged; try again.", retry: true };
}

async function loadPanel(): Promise<{ cart: Cart | null; order: Order | null }> {
  const [c, o] = await Promise.all([fetch("/api/cart"), fetch("/api/orders/latest")]);
  return { cart: c.ok ? await c.json() : null, order: o.ok ? await o.json() : null };
}

export function GenieChat() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [panelLoading, setPanelLoading] = useState(true);
  const [input, setInput] = useState("");
  const [switching, setSwitching] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reload, setReload] = useState(0); // bumps to re-fetch profile + panel
  const [tick, setTick] = useState(0); // bumps to re-poll the order status
  const endRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, error, regenerate, clearError, setMessages } = useChat({
    transport: new DefaultChatTransport({ api: "/api/genie" }),
  });
  const busy = status === "submitted" || status === "streaming";

  // Plan G17: a food idea for the weather at their delivery area.
  const [weatherIdea, setWeatherIdea] = useState<string | null>(null);
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !cancelled && setWeatherIdea(j?.idea ?? null))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile]);

  // Plan G17: read each finished reply aloud when the user turned that on.
  const [speakOn] = useSpeakSetting();
  const spoken = useRef<string | null>(null);
  useEffect(() => {
    const last = messages.at(-1);
    if (status !== "ready" || !last || last.role !== "assistant" || spoken.current === last.id) return;
    spoken.current = last.id;
    if (speakOn) speak(last.parts.map((p) => (p.type === "text" ? p.text : "")).join(" "));
  }, [status, messages, speakOn]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/profile").then(async (r) => {
      if (cancelled) return;
      if (r.status === 401) router.replace("/login");
      else if (r.ok) {
        const j = await r.json();
        setProfile({ ...j.user, usual: j.usual ?? null });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router, reload]);

  // Refresh the side panel whenever a cart or order tool finishes.
  const finishedCartCalls = useMemo(
    () =>
      messages
        .flatMap((m) => m.parts)
        .filter((p) => p.type === "dynamic-tool" && CART_TOOLS.has(p.toolName) && p.state === "output-available").length,
    [messages],
  );
  useEffect(() => {
    let cancelled = false;
    loadPanel().then((p) => {
      if (cancelled) return;
      setCart(p.cart);
      setOrder(p.order);
      setPanelLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [finishedCartCalls, tick, reload]);

  // Live order status while an order is in progress (plan G16): the server
  // pushes changes over Server-Sent Events; the browser reconnects on its own.
  // Polling every 15 s is only the fallback for browsers without EventSource.
  const live = !!order && !["delivered", "cancelled"].includes(order.status);
  const liveId = live ? order.order_id : null;
  useEffect(() => {
    if (!liveId) return;
    if (typeof EventSource === "undefined") {
      const t = setInterval(() => setTick((n) => n + 1), 15_000);
      return () => clearInterval(t);
    }
    const es = new EventSource(`/api/orders/${encodeURIComponent(liveId)}/stream`);
    es.addEventListener("status", (e) => {
      const o = JSON.parse((e as MessageEvent<string>).data) as Order;
      setOrder((prev) => (prev && prev.order_id !== o.order_id ? prev : o));
    });
    es.addEventListener("end", () => es.close());
    return () => es.close();
  }, [liveId]);

  // Keep the newest message in view.
  const lastLen = JSON.stringify(messages.at(-1)?.parts ?? []).length;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, lastLen, status]);

  const previewId = useMemo(() => currentPreviewId(messages), [messages]);
  const placedIds = useMemo(
    () =>
      new Set(
        messages
          .flatMap((m) => m.parts)
          .filter((p) => p.type === "dynamic-tool" && p.toolName === "place_order" && p.state === "output-available")
          .map((p) => (p.type === "dynamic-tool" ? String((p.input as { confirmation_id?: string })?.confirmation_id ?? "").toUpperCase() : "")),
      ),
    [messages],
  );

  function send(text: string) {
    if (!text.trim() || busy) return;
    if (error) clearError();
    void sendMessage({ text: text.trim() });
    setInput("");
  }

  async function switchPersona(persona: string) {
    setSwitching(persona);
    const r = await fetch("/api/demo/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ persona }),
    });
    setSwitching(null);
    if (!r.ok) return;
    stop();
    setMessages([]);
    clearError();
    setPanelLoading(true);
    setReload((n) => n + 1);
    setSheetOpen(false);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  const err = error ? friendly(error) : null;
  const profileLine = profile
    ? [profile.city, profile.diet === "nonveg" ? "Non-veg" : profile.diet[0].toUpperCase() + profile.diet.slice(1), ...profile.allergens.map((a) => `No ${a}`), profile.budget ? `Budget ₹${profile.budget}` : null]
        .filter(Boolean)
        .join(" · ")
    : "";

  const panel = (
    <SidePanel profile={profile} cart={cart} order={order} loading={panelLoading} switching={switching} onPersona={(e) => void switchPersona(e)} />
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      {/* Rail (desktop) */}
      <nav aria-label="Main" className="hidden w-[76px] shrink-0 flex-col items-center gap-3 border-r border-line py-5 md:flex">
        <Link href="/" aria-label="Twiggy home">
          <Logo size={36} />
        </Link>
        <span aria-current="page" title="Genie" className="mt-4 flex size-11 items-center justify-center rounded-xl bg-chip">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M3 4h14v9H8l-4 3v-3H3z" stroke="#e8edea" strokeWidth="1.6" fill="none" strokeLinejoin="round" /></svg>
          <span className="sr-only">Genie</span>
        </span>
        <Link href="/connect" title="Connect an assistant" className="flex size-11 items-center justify-center rounded-xl hover:bg-chip">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M8 12l4-4M7 9L5 11a2.8 2.8 0 004 4l2-2M13 11l2-2a2.8 2.8 0 00-4-4L9 7" stroke="#9aa7a0" strokeWidth="1.6" fill="none" strokeLinecap="round" /></svg>
          <span className="sr-only">Connect an assistant</span>
        </Link>
        <button onClick={() => void logout()} title="Log out" className="mt-auto flex size-11 items-center justify-center rounded-xl hover:bg-chip">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M12 4h3v12h-3M8 6l-4 4 4 4M4 10h9" stroke="#9aa7a0" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="sr-only">Log out</span>
        </button>
      </nav>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-10 md:py-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="md:hidden">
              <Logo size={30} />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight md:text-[22px]">Genie</h1>
              <p className="truncate text-xs text-muted md:hidden">{profileLine}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-4">
            <span className="hidden text-[13px] text-muted md:inline">{profileLine && `Ordering for ${profileLine}`}</span>
            <SpeakToggle />
            {messages.length > 0 && (
              <button onClick={() => { stop(); setMessages([]); clearError(); }} className="min-h-11 rounded-full border border-line-strong px-4 text-[13px] font-semibold hover:border-accent">
                New chat
              </button>
            )}
            <Link href="/connect" className="flex min-h-11 items-center px-1 text-[13px] text-muted md:hidden">
              Connect
            </Link>
            <button onClick={() => void logout()} className="min-h-11 px-1 text-[13px] text-muted md:hidden">
              Log out
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[800px] flex-col gap-4 px-4 py-6 md:px-10 md:py-7">
            {messages.length === 0 && (
              <div className="flex flex-col gap-5 pt-[8vh]">
                <div>
                  <p className="font-display text-2xl font-bold tracking-tight md:text-3xl">What are you hungry for?</p>
                  <p className="mt-2 max-w-xl text-muted">
                    Genie searches Twiggy for you and only shows dishes that fit your profile. Nothing is ordered until you say yes to a preview.
                  </p>
                </div>
                {profile ? (
                  <div className="flex flex-wrap gap-2">
                    {suggestions(profile, weatherIdea).slice(0, 5).map((s) => (
                      <button key={s} onClick={() => send(s)} className="min-h-11 rounded-full border border-line-strong px-4 text-left text-sm hover:border-accent">
                        {s}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <Spinner /> Loading your profile…
                  </p>
                )}
              </div>
            )}

            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="max-w-[85%] self-end whitespace-pre-wrap rounded-[18px] border border-[#2e3a34] bg-chip px-4 py-3">
                  {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                </div>
              ) : (
                <div key={m.id} className="leading-relaxed">
                  {m.parts.map((p, i) => {
                    if (p.type === "text") return <RichText key={i} text={p.text} />;
                    if (p.type !== "dynamic-tool") return null;
                    const out = p.state === "output-available" ? toolOutput(p.output) : null;
                    const ok = out && !out.isError;
                    return (
                      <div key={p.toolCallId}>
                        <ToolCard part={p} />
                        {out && <SafetyBadge tool={p.toolName} data={out.data} refused={out.isError} />}
                        {ok && p.toolName === "preview_order" && (
                          <PreviewCard
                            data={out.data}
                            disabled={busy}
                            onYes={send}
                            state={
                              placedIds.has(String(out.data.confirmation_id))
                                ? "ordered"
                                : previewId === out.data.confirmation_id
                                  ? "current"
                                  : "replaced"
                            }
                          />
                        )}
                        {ok && p.toolName === "place_order" && (
                          <PlacedCard data={out.data} live={order && order.order_id === out.data.order_id ? order : null} />
                        )}
                      </div>
                    );
                  })}
                  {m.id === messages.at(-1)?.id && !busy && (m.metadata as { choices?: Choices } | undefined)?.choices && (
                    <ChoicePicker choices={(m.metadata as { choices: Choices }).choices} onPick={send} />
                  )}
                  {(m.metadata as { model?: string } | undefined)?.model && (
                    <p className="mt-1 font-mono text-[11px] text-muted">{(m.metadata as { model: string }).model}</p>
                  )}
                </div>
              ),
            )}

            {status === "submitted" && (
              <p className="flex items-center gap-2 text-sm text-muted" role="status">
                <Spinner /> Genie is thinking…
              </p>
            )}
            {err && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-sm">
                <span className="flex-1">{err.text}</span>
                {err.retry ? (
                  <button onClick={() => void regenerate()} className="min-h-11 rounded-full border border-danger/50 px-4 font-semibold">
                    Try again
                  </button>
                ) : (
                  <Link href="/connect" className="min-h-11 content-center rounded-full border border-danger/50 px-4 font-semibold">
                    Open Connect
                  </Link>
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Cart bar (phone) */}
        <button
          onClick={() => setSheetOpen(true)}
          className="mx-4 mb-2.5 flex min-h-11 items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left text-sm lg:hidden"
          aria-haspopup="dialog"
        >
          <span className="flex-1">
            {cart && cart.items.length ? `Cart · ₹${cart.total}` : "Cart is empty"}
            {order && live && ` · order ${order.status.replaceAll("_", " ")}`}
          </span>
          {profile?.budget ? (
            <span className="h-1.5 w-20 rounded-full bg-line">
              <span className={`block h-1.5 rounded-full ${(cart?.total ?? 0) > profile.budget ? "bg-warn" : "bg-accent"}`} style={{ width: `${Math.min(100, Math.round(((cart?.total ?? 0) / profile.budget) * 100))}%` }} />
            </span>
          ) : null}
          <span className="text-xs text-muted">Details</span>
        </button>

        <form
          className="mx-auto w-full max-w-[800px] px-4 pb-5 md:px-10 md:pb-7"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className="flex items-center gap-2 rounded-full border border-[#2e3a34] bg-raised py-1.5 pl-5 pr-1.5 focus-within:border-accent">
            <label htmlFor="genie-input" className="sr-only">
              Message Genie
            </label>
            <input
              id="genie-input"
              className="min-h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted focus-visible:outline-none"
              placeholder="What are you hungry for?"
              autoComplete="off"
              maxLength={1000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <VoiceButton onText={setInput} disabled={busy} />
            {busy ? (
              <button type="button" onClick={() => stop()} aria-label="Stop" className="flex size-11 items-center justify-center rounded-full bg-line">
                <span className="size-3.5 rounded-sm bg-ink" aria-hidden />
              </button>
            ) : (
              <button aria-label="Send" disabled={!input.trim()} className="flex size-11 items-center justify-center rounded-full bg-accent disabled:opacity-40">
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d="M9 14V4M5 8l4-4 4 4" stroke="#0d1210" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
              </button>
            )}
          </div>
        </form>
      </main>

      {/* Side panel (desktop) */}
      <aside className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-line p-6 lg:block">{panel}</aside>

      {/* Side panel as a sheet (phone and tablet) */}
      {sheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cart and order"
          className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden"
          onKeyDown={(e) => e.key === "Escape" && setSheetOpen(false)}
        >
          <button aria-label="Close" className="absolute inset-0 bg-black/60" onClick={() => setSheetOpen(false)} />
          <div className="relative max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-5">
            <div className="mb-4 flex justify-end">
              <button autoFocus onClick={() => setSheetOpen(false)} className="min-h-11 rounded-full border border-line-strong px-4 text-sm font-semibold">
                Close
              </button>
            </div>
            {panel}
          </div>
        </div>
      )}
    </div>
  );
}

function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r="18" fill="#c5f04a" />
      <path d="M10 22c4-1 5-10 8-10s4 9 8 10" stroke="#0d1210" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}
