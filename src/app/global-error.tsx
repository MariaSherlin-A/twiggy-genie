"use client";
// Rule 8.2: even an error in the root layout shows a friendly page.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1>Something went wrong</h1>
          <p style={{ color: "#737373" }}>Twiggy hit a problem. Please try again.</p>
          <button onClick={() => retry()} style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "#ea580c", color: "white" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
