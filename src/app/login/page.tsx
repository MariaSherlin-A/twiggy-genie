"use client";
// Login (Saffron Pro design). Demo people first: one click creates a fresh
// copy of that profile and logs in, so judges never share a cart.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERSONAS } from "@/lib/personas";
import { Backdrop, Wordmark } from "@/components/brand";
import { ALLERGENS, CITIES, DIETS } from "@/lib/profile";

const DIET_LABEL: Record<string, string> = { veg: "Vegetarian", jain: "Jain", egg: "Eggetarian", nonveg: "Non-veg" };
const ALLERGEN_LABEL: Record<string, string> = { dairy: "Dairy", gluten: "Gluten", soy: "Soy", peanut: "Peanut", tree_nut: "Tree nuts", egg: "Egg", shellfish: "Shellfish" };
const FIELD = "min-h-12 rounded-xl border border-line-strong bg-surface px-4 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent-soft";

/** The server's reason for a refused sign-up or login, in plain words. */
async function reason(res: Response | null, fallback: string) {
  if (!res) return "Couldn't reach Twiggy. Check your connection.";
  const j = (await res.json().catch(() => null)) as { message?: string; details?: { path: string; message: string }[] } | null;
  const d = j?.details?.[0];
  if (d) return d.path === "password" ? "Password must be at least 8 characters." : d.path === "email" ? "Please enter a valid email address." : `${d.path}: ${d.message}`;
  if (res.status === 409) return "An account with this email already exists. Log in instead.";
  return j?.message ?? fallback;
}

const AVATAR = ["from-[#ff922b] to-[#e8590c]", "from-[#20c997] to-[#0ca678]", "from-[#f06595] to-[#d6336c]", "from-[#845ef7] to-[#5f3dc4]"];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>(CITIES[0]);
  const [diet, setDiet] = useState<string>("veg");
  const [allergies, setAllergies] = useState<string[]>([]);
  const [budget, setBudget] = useState("");

  async function signup() {
    setBusy("signup");
    setError(null);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, city, diet, allergens: allergies, ...(name.trim() ? { name: name.trim() } : {}), ...(budget ? { budget: Number(budget) } : {}) }),
    }).catch(() => null);
    if (res?.ok) return router.push("/genie");
    setBusy(null);
    setError(await reason(res, "Sign-up failed"));
  }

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
    setError(await reason(res, "Login failed"));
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
            <span className="h-px flex-1 bg-line" /> or use your own account <span className="h-px flex-1 bg-line" />
          </div>

          <div role="tablist" aria-label="Account" className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-chip p-1 text-sm font-semibold">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`min-h-10 rounded-full transition ${mode === m ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink"}`}
              >
                {m === "login" ? "Log in" : "Create account"}
              </button>
            ))}
          </div>

          <form
            className="flex flex-col gap-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              void (mode === "signup" ? signup() : login(email, password));
            }}
          >
            {mode === "signup" && (
              <>
                <label className="sr-only" htmlFor="name">Your name</label>
                <input id="name" className={FIELD} placeholder="Your name (optional)" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </>
            )}
            <label className="sr-only" htmlFor="email">Email</label>
            <input
              id="email"
              className={FIELD}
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
              className={FIELD}
              type="password"
              placeholder={mode === "signup" ? "Password (8+ characters)" : "Password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              minLength={mode === "signup" ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {mode === "signup" && (
              <fieldset className="flex flex-col gap-3 rounded-2xl border border-line bg-raised p-4">
                <legend className="px-1 text-sm font-semibold">Your food rules: Genie applies them to every dish</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
                    City
                    <select className={`${FIELD} text-ink`} value={city} onChange={(e) => setCity(e.target.value)}>
                      {CITIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
                    Diet
                    <select className={`${FIELD} text-ink`} value={diet} onChange={(e) => setDiet(e.target.value)}>
                      {DIETS.map((d) => (
                        <option key={d} value={d}>
                          {DIET_LABEL[d]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-muted">Allergies</span>
                  <div className="flex flex-wrap gap-2">
                    {ALLERGENS.map((a) => {
                      const on = allergies.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setAllergies((l) => (on ? l.filter((x) => x !== a) : [...l, a]))}
                          className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold transition ${on ? "border-danger bg-danger-soft text-danger" : "border-line-strong bg-surface text-muted hover:text-ink"}`}
                        >
                          {on ? "✕ " : ""}
                          {ALLERGEN_LABEL[a]}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
                  Budget per order (optional)
                  <input className={`${FIELD} text-ink`} type="number" inputMode="numeric" min={50} max={100000} step={10} placeholder="e.g. 400" value={budget} onChange={(e) => setBudget(e.target.value)} />
                </label>
              </fieldset>
            )}
            <button disabled={!!busy} className="btn-primary flex min-h-12 items-center justify-center gap-2 rounded-full px-3 disabled:opacity-50">
              {mode === "signup" ? (busy === "signup" ? <>{spinner} Creating your account…</> : "Create account and start") : busy && busy === email ? <>{spinner} Logging in…</> : "Log in"}
            </button>
            {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          </form>
        </section>
      </main>
    </div>
  );
}
