"use client";
// Login (Night market design). Demo people first: one click creates a fresh
// copy of that profile and logs in, so judges never share a cart.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERSONAS } from "@/lib/personas";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function login(e: string, p: string, persona?: string) {
    setBusy(persona ?? e);
    setError(null);
    const res = await fetch(persona ? "/api/demo/login" : "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(persona ? { persona } : { email: e, password: p }),
    }).catch(() => null);
    if (res?.ok) return router.push("/genie");
    setBusy(null);
    setError(res ? ((await res.json().catch(() => null))?.message ?? "Login failed") : "Couldn't reach Twiggy. Check your connection.");
  }

  const spinner = <span aria-hidden className="inline-block size-4 animate-spin rounded-full border-2 border-line-strong border-t-accent" />;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-5 py-14">
      <Link href="/" className="flex items-center gap-2.5 self-start">
        <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden><circle cx="18" cy="18" r="18" fill="#c5f04a" /><path d="M10 22c4-1 5-10 8-10s4 9 8 10" stroke="#0d1210" strokeWidth="2.6" fill="none" strokeLinecap="round" /></svg>
        <span className="font-display text-lg font-bold">Twiggy Genie</span>
      </Link>

      <section className="flex flex-col gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">Try it as a demo person</h1>
        <p className="text-sm text-muted">
          Each has a different diet, allergy and city, so Genie shows different food. One click gives you your own fresh copy: no sign-up, and nobody else&apos;s cart.
        </p>
        <ul className="flex flex-col gap-2">
          {PERSONAS.map((t) => (
            <li key={t.email}>
              <button
                disabled={!!busy}
                onClick={() => void login("", "", t.id)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left hover:border-accent disabled:opacity-60"
              >
                <span className="flex-1">
                  <span className="block font-semibold">{t.label}</span>
                </span>
                {busy === t.id && spinner}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted">Or log in with your account</h2>
        <form
          className="flex flex-col gap-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            void login(email, password);
          }}
        >
          <label className="sr-only" htmlFor="email">Email</label>
          <input
            id="email"
            className="min-h-11 rounded-lg border border-line bg-raised px-3"
            type="email"
            placeholder="Email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <label className="sr-only" htmlFor="password">Password</label>
          <input
            id="password"
            className="min-h-11 rounded-lg border border-line bg-raised px-3"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button disabled={!!busy} className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-3 font-bold text-ground disabled:opacity-50">
            {busy && busy === email ? <>{spinner} Logging in…</> : "Log in"}
          </button>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </form>
      </section>
    </main>
  );
}
