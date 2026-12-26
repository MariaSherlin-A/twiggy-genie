// /genie: the chat is a client component; Suspense lets the static shell
// prerender while useChat (which creates a random chat id) renders on demand.
import type { Metadata } from "next";
import { Suspense } from "react";
import { GenieChat } from "./chat";

export const metadata: Metadata = { title: "Chat" };

export default function GeniePage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="flex flex-1 items-center justify-center gap-2 text-muted">
          <span aria-hidden className="inline-block size-4 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
          Loading Genie…
        </p>
      }
    >
      <GenieChat />
    </Suspense>
  );
}
