// Shared brand pieces for the Saffron Pro look: the logo, the drifting colour
// backdrop used on the welcome pages, and a one-shot confetti burst.

/** Saffron disc with Genie's spark: a four-point star over a little steam curl. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      {/* Solid fills only: a gradient <defs> inside a hidden copy (the desktop rail on phones) would leave other copies blank. */}
      <rect width="40" height="40" rx="12" fill="#f2600c" />
      <path d="M0 12A12 12 0 0112 0h16a12 12 0 0112 12v6C30 10 12 8 0 22z" fill="#ff8a2a" opacity=".55" />
      <path d="M20 8.5l2.2 6.3 6.3 2.2-6.3 2.2L20 25.5l-2.2-6.3-6.3-2.2 6.3-2.2z" fill="#fff" />
      <path d="M13 31c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0" stroke="#fff" strokeOpacity=".85" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ size = 36 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <Logo size={size} />
      <span className="font-display text-lg font-bold tracking-tight">
        Twiggy <span className="brand-gradient-text">Genie</span>
      </span>
    </span>
  );
}

/** Soft saffron, rose and mint blobs drifting slowly behind a page. Decorative only. */
export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute -left-24 -top-24 size-[420px] animate-float rounded-full bg-[#ffb36b] opacity-40 blur-3xl" />
      <div className="absolute -right-32 top-1/4 size-[460px] animate-float-slow rounded-full bg-[#ff8fb1] opacity-25 blur-3xl" />
      <div className="absolute -bottom-40 left-1/3 size-[480px] animate-float rounded-full bg-[#7ee2b8] opacity-25 blur-3xl" />
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{ backgroundImage: "radial-gradient(rgb(42 27 61 / 0.07) 1px, transparent 1px)", backgroundSize: "22px 22px" }}
      />
    </div>
  );
}

const CONFETTI_COLOURS = ["#ff7a1a", "#ffd43b", "#0ca678", "#d6336c", "#7950f2", "#ff922b"];

/** A one-shot burst of 18 pieces from the centre of its parent (which needs `relative`). */
export function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      {Array.from({ length: 18 }, (_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const dist = 70 + ((i * 37) % 60);
        return (
          <span
            key={i}
            className="absolute left-1/2 top-1/3 block h-2.5 w-1.5 rounded-sm"
            style={
              {
                background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
                "--dx": `${Math.round(Math.cos(angle) * dist)}px`,
                "--dy": `${Math.round(Math.sin(angle) * dist + 30)}px`,
                "--rot": `${(i * 97) % 360}deg`,
                animation: `confetti 1.1s cubic-bezier(0.2, 0.7, 0.3, 1) ${i * 12}ms both`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
