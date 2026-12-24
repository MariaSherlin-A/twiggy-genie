// Rule 8.2: a friendly 404 instead of a bare one.
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-neutral-500">That page doesn&apos;t exist. Try Genie or the home page.</p>
      <div className="flex justify-center gap-3">
        <Link href="/genie" className="rounded-lg bg-orange-600 px-4 py-2 font-medium text-white">Chat with Genie</Link>
        <Link href="/" className="rounded-lg border border-neutral-300 px-4 py-2 dark:border-neutral-700">Home</Link>
      </div>
    </main>
  );
}
