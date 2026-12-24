// Home page (Night market design).
import Link from "next/link";
const pieces = [
  {
    name: "Twiggy Commerce API",
    detail: "Restaurants, menus, carts, orders and an order-status simulator.",
  },
  {
    name: "Twiggy MCP server",
    detail: "Remote MCP at /mcp with per-user bearer tokens and 12 ordering tools.",
  },
  {
    name: "Genie",
    detail: "Twiggy's own chat agent, using the same MCP tools, with a live cart.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-10 px-6 py-20">
      <header className="space-y-3">
        <p className="text-sm font-medium uppercase tracking-widest text-accent">
          Twiggy Genie
        </p>
        <h1 className="font-display text-4xl font-bold tracking-tight">
          Order food from any AI assistant, safely.
        </h1>
        <p className="text-lg text-muted">
          Allergen, diet and budget rules are enforced in code, and no order is
          placed without your confirmation.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-3">
        {pieces.map((p) => (
          <li key={p.name} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="font-medium">{p.name}</h2>
            <p className="mt-2 text-sm text-muted">{p.detail}</p>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-3">
        <Link href="/genie" className="flex min-h-11 items-center rounded-full bg-accent px-5 font-bold text-ground">
          Chat with Genie
        </Link>
        <Link href="/connect" className="flex min-h-11 items-center rounded-full border border-line-strong px-5 hover:border-accent">
          Connect your AI assistant
        </Link>
        <Link href="/login" className="flex min-h-11 items-center rounded-full border border-line-strong px-5 hover:border-accent">
          Log in
        </Link>
      </div>
    </main>
  );
}
