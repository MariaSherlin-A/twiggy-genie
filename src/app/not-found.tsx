// Rule 8.2: a friendly 404 instead of a bare one.
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16 text-center">
      <h1 className="font-display text-2xl font-bold">Page not found</h1>
      <p className="text-muted">That page doesn&apos;t exist. Try Genie or the home page.</p>
      <div className="flex justify-center gap-3">
        <Link href="/genie" className="btn-primary rounded-full px-5 py-2.5">Chat with Genie</Link>
        <Link href="/" className="btn-ghost rounded-full px-5 py-2.5 font-semibold">Home</Link>
      </div>
    </main>
  );
}
