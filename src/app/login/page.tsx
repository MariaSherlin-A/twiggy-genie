"use client";
// Login (Saffron Pro design). Demo people first: one click creates a fresh
// copy of that profile and logs in, so judges never share a cart.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERSONAS } from "@/lib/personas";
import { Backdrop, Wordmark } from "@/components/brand";

const AVATAR = ["from-[#ff922b] to-[#e8590c]", "from-[#20c997] to-[#0ca678]", "from-[#f06595] to-[#d6336c]", "from-[#845ef7] to-[#5f3dc4]"];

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
    <div className="relative flex flex-1 flex-col">
      <Backdrop />
      <header className="mx-auto flex w-full max-w-6xl items-center px-5 py-5 md:px-8">
        <Link href="/" aria-label="Twiggy Genie home">
          <Wordmark />
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 pb-14 md:px-8 lg:grid-cols-[1fr_1.05fr]">
        <section className="animate-rise">
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            Hungry? <span className="brand-gradient-text">Pick a person</span> and start.
          </h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-muted">
            Each demo person has a different diet, allergy and city, so Genie shows them different food. One click gives you a fresh copy: no sign-up, and nobody else&apos;s cart.
          </p>
          <ul className="mt-6 flex flex-col gap-2 text-sm text-muted">
            <li className="flex items-center gap-2"><span className="text-ok">✓</span> Unsafe dishes are filtered out in code</li>
            <li className="flex items-center gap-2"><span className="text-ok">✓</span> Nothing is ordered until you say yes</li>
            <li className="flex items-center gap-2"><span className="text-ok">✓</span> Type, speak, or pick from a list</li>
          </ul>
        </section>

        <section className="animate-rise rounded-3xl border border-line bg-surface/90 p-5 shadow-lift backdrop-blur [animation-delay:100ms] md:p-7">
          <h2 className="font-display text-xl font-bold">Try it as a demo person</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {PERSONAS.map((t, i) => (
              <li key={t.email}>
                <button
                  disabled={!!busy}
                  onClick={() => void login("", "", t.id)}
                  className="card-lift flex h-full w-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-card disabled:opacity-60"
                >
                  <span className="flex items-center gap-3">
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-display text-lg font-bold text-white ${AVATAR[i % AVATAR.length]}`}>
                      {t.name[0]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display font-bold">{t.name.replace(" (demo)", "")}</span>
                      <span className="block text-xs text-muted">{t.city}</span>
                    </span>
                    {busy === t.id ? spinner : (
                      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="text-accent">
                        <path d="M4 9h10M10 5l4 4-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-ok-soft px-2.5 py-0.5 text-xs font-semibold text-ok-ink">{t.diet === "nonveg" ? "Non-veg" : t.diet === "jain" ? "Jain" : "Veg"}</span>
                    {t.allergens.map((a) => (
                      <span key={a} className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold text-danger">No {a}</span>
                    ))}
                    {t.budget && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-ink">₹{t.budget} budget</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="my-6 flex items-center gap-3 text-xs font-semibold text-muted">
            <span className="h-px flex-1 bg-line" /> or log in with your account <span className="h-px flex-1 bg-line" />
          </div>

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
              className="min-h-12 rounded-xl border border-line-strong bg-surface px-4 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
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
              className="min-h-12 rounded-xl border border-line-strong bg-surface px-4 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft"
              type="password"
              placeholder="Password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button disabled={!!busy} className="btn-primary flex min-h-12 items-center justify-center gap-2 rounded-full px-3 disabled:opacity-50">
              {busy && busy === email ? <>{spinner} Logging in…</> : "Log in"}
            </button>
            {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          </form>
        </section>
      </main>
    </div>
  );
}
