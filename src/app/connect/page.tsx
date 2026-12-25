"use client";
// /connect (plan G10): create an MCP token and copy a ready-made setup snippet
// for Claude Desktop, Claude Code, Cursor or MCP Inspector. Functional layout;
// the visual design comes with G11/G12.
import Link from "next/link";
import { Backdrop, Wordmark } from "@/components/brand";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

type Token = { id: string; label: string | null; created_at: string; expires_at: string | null; revoked: boolean };
type Client = "claude-desktop" | "claude-code" | "cursor" | "inspector";

const CLIENTS: { id: Client; name: string }[] = [
  { id: "claude-desktop", name: "Claude Desktop" },
  { id: "claude-code", name: "Claude Code" },
  { id: "cursor", name: "Cursor" },
  { id: "inspector", name: "MCP Inspector" },
];

function snippet(client: Client, url: string, token: string) {
  switch (client) {
    case "claude-desktop":
      // mcp-remote bridges Claude Desktop (stdio) to our HTTP server. The header
      // goes through an env var because Windows mangles spaces inside args.
      return JSON.stringify(
        {
          mcpServers: {
            twiggy: {
              command: "npx",
              args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"],
              env: { AUTH_HEADER: `Bearer ${token}` },
            },
          },
        },
        null,
        2,
      );
    case "claude-code":
      return `claude mcp add --transport http twiggy ${url} --header "Authorization: Bearer ${token}"`;
    case "cursor":
      return JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
    case "inspector":
      return `npx @modelcontextprotocol/inspector\n\nTransport: Streamable HTTP\nURL: ${url}\nHeader: Authorization = Bearer ${token}`;
  }
}

const WHERE: Record<Client, string> = {
  "claude-desktop":
    "Claude Desktop → Settings → Developer → Edit Config. Paste this into claude_desktop_config.json (merge with any servers already there), save, then quit and reopen Claude Desktop. Needs Node.js installed.",
  "claude-code": "Run this in a terminal, then start Claude Code and type /mcp to check that twiggy is connected.",
  cursor: "Cursor → Settings → MCP → Add new server, or paste into ~/.cursor/mcp.json.",
  inspector: "Run the command, then fill in the connection form with these values and click Connect.",
};

export default function ConnectPage() {
  const router = useRouter();
  // window.location.origin on the client, "" during prerender (no hydration mismatch).
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [label, setLabel] = useState("Claude Desktop");
  const [client, setClient] = useState<Client>("claude-desktop");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tokens").then(async (r) => {
      if (cancelled) return;
      if (r.status === 401) router.replace("/login");
      else if (r.ok) setTokens((await r.json()).tokens);
    });
    return () => {
      cancelled = true;
    };
  }, [router, reload]);

  async function create() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: label.trim() || undefined }),
    });
    setBusy(false);
    if (!r.ok) return setError((await r.json().catch(() => null))?.message ?? "Could not create a token");
    setNewToken((await r.json()).token);
    setReload((n) => n + 1);
  }

  async function revoke(id: string) {
    await fetch(`/api/tokens/${id}`, { method: "DELETE" });
    setReload((n) => n + 1);
  }

  const url = `${origin}/mcp`;
  const text = snippet(client, url, newToken ?? "tg_YOUR_TOKEN");

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="relative flex flex-1 flex-col">
    <Backdrop />
    <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-5">
      <Link href="/" aria-label="Twiggy Genie home"><Wordmark size={32} /></Link>
      <Link href="/genie" className="btn-ghost flex min-h-11 items-center rounded-full px-4 text-sm font-semibold">Open Genie</Link>
    </header>
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 pb-12">
      <header className="animate-rise space-y-2 pt-2">
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">Connect <span className="brand-gradient-text">your AI assistant</span></h1>
        <p className="text-muted">
          Order from Claude Desktop, Claude Code, Cursor or any MCP client. They use the same tools and safety rules as Genie:
          your diet and allergens are applied, and nothing is ordered until you confirm a preview.
        </p>
      </header>

      <section className="animate-rise space-y-3 rounded-3xl border border-line bg-surface p-5 shadow-card">
        <h2 className="flex items-center gap-3 font-display font-bold"><span className="btn-primary flex size-8 items-center justify-center rounded-full text-sm">1</span> Create a token</h2>
        <div className="flex flex-wrap gap-2">
          <input
            className="min-h-11 flex-1 rounded-xl border border-line-strong bg-surface px-4 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label, e.g. Claude Desktop"
            maxLength={60}
          />
          <button onClick={() => void create()} disabled={busy} className="btn-primary rounded-full px-5 py-2.5 disabled:opacity-50">
            {busy ? "Creating…" : "Create token"}
          </button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        {newToken && (
          <p className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-sm text-ink">
            Your token is filled into the snippet below. Copy it now: it won&apos;t be shown again. Anyone with it can order
            as you, so keep it private and revoke it below if it leaks.
          </p>
        )}
      </section>

      <section className="animate-rise space-y-3 rounded-3xl border border-line bg-surface p-5 shadow-card">
        <h2 className="flex items-center gap-3 font-display font-bold"><span className="btn-primary flex size-8 items-center justify-center rounded-full text-sm">2</span> Add Twiggy to your assistant</h2>
        <div className="flex flex-wrap gap-2" role="tablist">
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={client === c.id}
              onClick={() => setClient(c.id)}
              className={`min-h-10 rounded-full border px-4 text-sm font-semibold transition ${client === c.id ? "border-accent bg-accent-soft text-accent-ink" : "border-line-strong bg-surface hover:border-accent"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">{WHERE[client]}</p>
        <div className="relative">
          <pre className="overflow-x-auto rounded-2xl bg-plum p-4 font-mono text-[13px] text-[#f8f0ff]">{text}</pre>
          <button onClick={() => void copy()} className="absolute right-2 top-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold text-ink shadow-card">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </section>

      <section className="animate-rise space-y-2 rounded-3xl border border-line bg-surface p-5 shadow-card">
        <h2 className="flex items-center gap-3 font-display font-bold"><span className="btn-primary flex size-8 items-center justify-center rounded-full text-sm">3</span> Try it</h2>
        <p className="text-sm text-muted">Ask your assistant, for example:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>&ldquo;Using Twiggy, find something spicy under ₹300 that arrives in 30 minutes.&rdquo;</li>
          <li>&ldquo;Add the first one to my cart and show me the order preview.&rdquo;</li>
          <li>&ldquo;Yes, place it.&rdquo; then &ldquo;Where is my order?&rdquo;</li>
        </ul>
        <p className="text-sm text-muted">
          The assistant must show you a preview (items, total, ETA, address) and get your yes before ordering. Twiggy refuses
          an order without a fresh preview.
        </p>
      </section>

      <section className="animate-rise space-y-2 rounded-3xl border border-line bg-surface p-5 shadow-card">
        <h2 className="font-display font-bold">Your tokens</h2>
        {tokens === null ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : tokens.length === 0 ? (
          <p className="text-sm text-muted">None yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line text-sm">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>
                  <span className="font-medium">{t.label ?? "Unnamed"}</span>{" "}
                  <span className="font-mono text-muted">{t.id}</span>
                  <span className="block text-muted">
                    Created {new Date(t.created_at).toLocaleDateString("en-IN")}
                    {t.expires_at && ` · valid until ${new Date(t.expires_at).toLocaleDateString("en-IN")}`}
                  </span>
                </span>
                {t.revoked ? (
                  <span className="text-muted">Revoked</span>
                ) : (
                  <button onClick={() => void revoke(t.id)} className="text-danger hover:underline">
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm">
        <Link href="/genie" className="font-semibold text-accent-ink hover:underline">
          Or use Genie, Twiggy&apos;s own chat →
        </Link>
      </p>
    </main>
    </div>
  );
}
