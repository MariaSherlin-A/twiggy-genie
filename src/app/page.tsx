// Temporary home page for the first deploy (G2).
import Link from "next/link";
// The real Genie chat design replaces this in G11/G12.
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
        <p className="text-sm font-medium uppercase tracking-widest text-orange-600">
          Twiggy Genie
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          Order food from any AI assistant, safely.
        </h1>
        <p className="text-lg text-neutral-500">
          Allergen, diet and budget rules are enforced in code, and no order is
          placed without your confirmation.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-3">
        {pieces.map((p) => (
          <li key={p.name} className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
            <h2 className="font-medium">{p.name}</h2>
            <p className="mt-2 text-sm text-neutral-500">{p.detail}</p>
          </li>
        ))}
      </ul>

      <div className="flex gap-3">
        <Link href="/genie" className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">
          Chat with Genie
        </Link>
        <Link href="/connect" className="rounded-lg border border-neutral-300 px-4 py-2 dark:border-neutral-700">
          Connect your AI assistant
        </Link>
        <Link href="/login" className="rounded-lg border border-neutral-300 px-4 py-2 dark:border-neutral-700">
          Log in
        </Link>
      </div>
    </main>
  );
}
