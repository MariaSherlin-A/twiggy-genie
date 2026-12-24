"use client";
// Login page. Plain for now; the visual design comes in G11/G12.
import { useRouter } from "next/navigation";
import { useState } from "react";

const TEST_LOGINS = [
  { email: "veg@twiggy.test", label: "Veg, peanut allergy · Bengaluru" },
  { email: "jain@twiggy.test", label: "Jain · Mumbai" },
  { email: "nonveg@twiggy.test", label: "Shellfish allergy · Chennai" },
  { email: "soy@twiggy.test", label: "Veg, soy allergy · Delhi" },
];
const TEST_PASSWORD = "twiggy-demo-2026";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function login(e: string, p: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: e, password: p }),
    });
    setBusy(false);
    if (res.ok) router.push("/genie");
    else setError((await res.json().catch(() => null))?.message ?? "Login failed");
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">Log in to Twiggy</h1>
      <form
        className="flex flex-col gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          void login(email, password);
        }}
      >
        <input
          className="rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
          type="email"
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className="rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button disabled={busy} className="rounded-lg bg-orange-600 px-3 py-2 font-medium text-white disabled:opacity-50">
          {busy ? "Logging in…" : "Log in"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-neutral-500">Test logins (one click)</h2>
        <ul className="space-y-2">
          {TEST_LOGINS.map((t) => (
            <li key={t.email}>
              <button
                disabled={busy}
                onClick={() => void login(t.email, TEST_PASSWORD)}
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-left text-sm hover:border-orange-500 dark:border-neutral-800"
              >
                <span className="font-medium">{t.email}</span>
                <span className="block text-neutral-500">{t.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
