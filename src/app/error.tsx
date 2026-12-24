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
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-neutral-500">Twiggy hit a problem loading this page. Your cart and orders are safe.</p>
      <div className="flex justify-center gap-3">
        <button onClick={() => retry()} className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">
          Try again
        </button>
        <Link href="/" className="rounded-lg border border-neutral-300 px-4 py-2 dark:border-neutral-700">
          Home
        </Link>
      </div>
    </main>
  );
}
