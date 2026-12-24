"use client";
// Rule 8.2: even an error in the root layout shows a friendly page.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#0d1210", color: "#e8edea", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1>Something went wrong</h1>
          <p style={{ color: "#9aa7a0" }}>Twiggy hit a problem. Please try again.</p>
          <button onClick={() => retry()} style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "#c5f04a", color: "#0d1210", fontWeight: 700 }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
