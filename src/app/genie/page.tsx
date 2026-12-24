// /genie: the chat is a client component; Suspense lets the static shell
// prerender while useChat (which creates a random chat id) renders on demand.
import { Suspense } from "react";
import { GenieChat } from "./chat";

export default function GeniePage() {
  return (
    <Suspense fallback={<p className="mx-auto w-full max-w-6xl px-4 py-6 text-neutral-500">Loading Genie…</p>}>
      <GenieChat />
    </Suspense>
  );
}
