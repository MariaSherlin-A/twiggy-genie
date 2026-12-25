"use client";
// Voice input with the browser's own speech recognition (Chrome, Edge, Safari).
// Speech is turned into text in the composer; nothing is sent until the user
// presses Send, so a misheard word never places or changes an order.
import { useRef, useState, useSyncExternalStore } from "react";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noop = () => () => {};

export function VoiceButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const supported = useSyncExternalStore(noop, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = recognitionClass();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-IN"; // Indian English; also copes with common Hinglish food words
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((res) => res[0]?.transcript ?? "")
        .join("")
        .trim();
      if (text) onText(text);
    };
    r.onerror = (e) => {
      setProblem(e.error === "not-allowed" ? "Microphone access was blocked" : e.error === "no-speech" ? "Didn't catch that, try again" : "Voice input stopped");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setProblem(null);
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-label={listening ? "Stop listening" : "Speak your order"}
        aria-pressed={listening}
        title={problem ?? (listening ? "Listening… tap to stop" : "Speak instead of typing")}
        className={`flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40 ${listening ? "animate-pulse bg-danger-soft" : "hover:bg-chip"}`}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <rect x="6.5" y="2" width="5" height="9" rx="2.5" fill="none" stroke={listening ? "#ff8a7a" : "#9aa7a0"} strokeWidth="1.6" />
          <path d="M4 8.5a5 5 0 0010 0M9 13.5V16" stroke={listening ? "#ff8a7a" : "#9aa7a0"} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {listening ? "Listening" : problem ?? ""}
      </span>
    </>
  );
}
