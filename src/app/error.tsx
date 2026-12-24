"use client";
// Rule 8.2: every error shows a friendly message, never a blank page.
import Link from "next/link";
import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16 text-center">
      <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
      <p className="text-muted">Twiggy hit a problem loading this page. Your cart and orders are safe.</p>
      <div className="flex justify-center gap-3">
        <button onClick={() => retry()} className="rounded-lg bg-accent px-4 py-2 font-medium text-ground">
          Try again
        </button>
        <Link href="/" className="rounded-lg border border-line px-4 py-2">
          Home
        </Link>
      </div>
    </main>
  );
}
