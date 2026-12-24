"use client";
// /connect (plan G10): create an MCP token and copy a ready-made setup snippet
// for Claude Desktop, Claude Code, Cursor or MCP Inspector. Functional layout;
// the visual design comes with G11/G12.
import Link from "next/link";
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
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Connect an AI assistant</h1>
        <p className="text-neutral-500">
          Order from Claude Desktop, Claude Code, Cursor or any MCP client. They use the same tools and safety rules as Genie:
          your diet and allergens are applied, and nothing is ordered until you confirm a preview.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="font-medium">1. Create a token</h2>
        <div className="flex flex-wrap gap-2">
          <input
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label, e.g. Claude Desktop"
            maxLength={60}
          />
          <button onClick={() => void create()} disabled={busy} className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white disabled:opacity-50">
            {busy ? "Creating…" : "Create token"}
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {newToken && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            Your token is filled into the snippet below. Copy it now: it won&apos;t be shown again. Anyone with it can order
            as you, so keep it private and revoke it below if it leaks.
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">2. Add Twiggy to your assistant</h2>
        <div className="flex flex-wrap gap-2" role="tablist">
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={client === c.id}
              onClick={() => setClient(c.id)}
              className={`rounded-full border px-3 py-1 text-sm ${client === c.id ? "border-orange-600 bg-orange-600 text-white" : "border-neutral-300 dark:border-neutral-700"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <p className="text-sm text-neutral-500">{WHERE[client]}</p>
        <div className="relative">
          <pre className="overflow-x-auto rounded-lg bg-neutral-100 p-4 text-sm dark:bg-neutral-900">{text}</pre>
          <button onClick={() => void copy()} className="absolute right-2 top-2 rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-800">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">3. Try it</h2>
        <p className="text-sm text-neutral-500">Ask your assistant, for example:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>&ldquo;Using Twiggy, find something spicy under ₹300 that arrives in 30 minutes.&rdquo;</li>
          <li>&ldquo;Add the first one to my cart and show me the order preview.&rdquo;</li>
          <li>&ldquo;Yes, place it.&rdquo; then &ldquo;Where is my order?&rdquo;</li>
        </ul>
        <p className="text-sm text-neutral-500">
          The assistant must show you a preview (items, total, ETA, address) and get your yes before ordering. Twiggy refuses
          an order without a fresh preview.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Your tokens</h2>
        {tokens === null ? (
          <p className="text-sm text-neutral-500">Loading…</p>
        ) : tokens.length === 0 ? (
          <p className="text-sm text-neutral-500">None yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 text-sm dark:divide-neutral-800 dark:border-neutral-800">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>
                  <span className="font-medium">{t.label ?? "Unnamed"}</span>{" "}
                  <span className="font-mono text-neutral-400">{t.id}</span>
                  <span className="block text-neutral-500">
                    Created {new Date(t.created_at).toLocaleDateString("en-IN")}
                    {t.expires_at && ` · valid until ${new Date(t.expires_at).toLocaleDateString("en-IN")}`}
                  </span>
                </span>
                {t.revoked ? (
                  <span className="text-neutral-400">Revoked</span>
                ) : (
                  <button onClick={() => void revoke(t.id)} className="text-red-600 hover:underline">
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm">
        <Link href="/genie" className="text-orange-600 hover:underline">
          Or use Genie, Twiggy&apos;s own chat →
        </Link>
      </p>
    </main>
  );
}
