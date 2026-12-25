"use client";
// Voice input with the browser's own speech recognition (Chrome, Edge, Safari).
// Speech is turned into text in the composer; nothing is sent until the user
// presses Send, so a misheard word never places or changes an order.
import { useRef, useState, useSyncExternalStore } from "react";
import { speakable } from "@/lib/genie/speakable";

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

// ---- voice out (plan G17 bonus) ------------------------------------------------
// "Read replies aloud" with the browser's own speech synthesis. Off by default;
// the choice is remembered on this device. Hindi script is read in hi-IN,
// everything else in en-IN. Markdown and ids are stripped before speaking.

const SPEAK_KEY = "genie-speak";
const speakListeners = new Set<() => void>();
const speakOn = () => typeof localStorage !== "undefined" && localStorage.getItem(SPEAK_KEY) === "1";
const subscribeSpeak = (cb: () => void) => {
  speakListeners.add(cb);
  return () => speakListeners.delete(cb);
};
const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function useSpeakSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeSpeak, speakOn, () => false);
  const set = (v: boolean) => {
    localStorage.setItem(SPEAK_KEY, v ? "1" : "0");
    if (!v && canSpeak()) window.speechSynthesis.cancel();
    speakListeners.forEach((l) => l());
  };
  return [on, set];
}

export function speak(text: string) {
  if (!canSpeak() || !text) return;
  const u = new SpeechSynthesisUtterance(speakable(text).slice(0, 600));
  u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
  u.rate = 1.05;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

export function SpeakToggle() {
  const supported = useSyncExternalStore(noop, canSpeak, () => false);
  const [on, set] = useSpeakSetting();
  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={() => set(!on)}
      aria-pressed={on}
      aria-label={on ? "Stop reading replies aloud" : "Read replies aloud"}
      title={on ? "Replies are read aloud" : "Read replies aloud"}
      className={`flex size-11 items-center justify-center rounded-full border ${on ? "border-accent bg-accent-soft" : "border-line-strong hover:border-accent"}`}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        <path d="M3 7h3l4-3v10l-4-3H3z" fill="none" stroke={on ? "#c5f04a" : "#9aa7a0"} strokeWidth="1.5" strokeLinejoin="round" />
        {on ? (
          <path d="M12.5 6.5a3.5 3.5 0 010 5M14.5 4.5a6.3 6.3 0 010 9" stroke="#c5f04a" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M12.5 7l3 4M15.5 7l-3 4" stroke="#9aa7a0" strokeWidth="1.5" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
