"use client";
// Voice input. Tap the mic, speak, tap again (or stop after 20 s): the clip is
// recorded in the browser (MediaRecorder) and turned into text by Whisper on
// the server (/api/voice), which handles Indian English and Hinglish well. The
// browser's own speech recognition failed quietly on some machines, so it is
// only a fallback where recording isn't possible. Either way the text only
// fills the message box: nothing is sent until the user presses Send, so a
// misheard word never places or changes an order. Every state is shown on
// screen, not in a tooltip.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
const canRecord = () => typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

const noop = () => () => {};
const MAX_MS = 20_000;

type Phase = "idle" | "listening" | "working" | "problem";

function micProblem(e: unknown): string {
  const name = (e as { name?: string; error?: string })?.name ?? (e as { error?: string })?.error ?? "";
  if (/NotAllowed|not-allowed|Security|service-not-allowed/i.test(name))
    return "Microphone is blocked. Click the lock icon in the address bar, allow the microphone, then try again.";
  if (/NotFound|audio-capture/i.test(name)) return "No microphone found. Plug one in or type instead.";
  if (/no-speech/i.test(name)) return "Didn't hear anything. Tap the mic and speak a little louder.";
  return "Voice input didn't work this time. Try again, or type.";
}

export function VoiceButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const supported = useSyncExternalStore(noop, () => canRecord() || recognitionClass() !== null, () => false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [seconds, setSeconds] = useState(0);
  const stopRef = useRef<() => void>(() => {});
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => () => {
    clearTimers();
    stopRef.current();
  }, []);

  if (!supported) return null;

  function fail(e: unknown) {
    clearTimers();
    setPhase("problem");
    setMessage(micProblem(e));
    timers.current.push(window.setTimeout(() => setPhase((p) => (p === "problem" ? "idle" : p)), 8000));
  }

  async function startRecording() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      fail(e);
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      clearTimers();
      const blob = new Blob(chunks, { type: (rec.mimeType || "audio/webm").split(";")[0] });
      if (blob.size < 1000) return fail({ error: "no-speech" });
      setPhase("working");
      setMessage("Turning your words into text…");
      try {
        const r = await fetch("/api/voice", { method: "POST", headers: { "content-type": blob.type }, body: blob });
        const j = (await r.json().catch(() => ({}))) as { text?: string; message?: string };
        if (!r.ok) {
          setPhase("problem");
          setMessage(j.message ? j.message[0].toUpperCase() + j.message.slice(1) + "." : "Voice input didn't work this time. Try again, or type.");
          timers.current.push(window.setTimeout(() => setPhase((p) => (p === "problem" ? "idle" : p)), 8000));
          return;
        }
        if (!j.text) return fail({ error: "no-speech" });
        onText(j.text);
        setPhase("idle");
      } catch (e) {
        fail(e);
      }
    };
    stopRef.current = () => rec.state === "recording" && rec.stop();
    rec.start();
    setPhase("listening");
    setMessage("Listening… tap the mic again when you're done");
    setSeconds(0);
    const started = Date.now();
    const tick = () => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
      if (Date.now() - started >= MAX_MS) stopRef.current();
      else timers.current.push(window.setTimeout(tick, 250));
    };
    timers.current.push(window.setTimeout(tick, 250));
  }

  function startRecognition() {
    const Ctor = recognitionClass();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-IN";
    r.interimResults = true;
    r.continuous = false;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results).map((res) => res[0]?.transcript ?? "").join("").trim();
      if (heard) setMessage(`“${heard}”`);
    };
    r.onerror = (e) => fail(e);
    r.onend = () => {
      if (heard) {
        onText(heard);
        setPhase("idle");
      } else setPhase((p) => (p === "listening" ? "idle" : p));
    };
    stopRef.current = () => r.stop();
    setPhase("listening");
    setMessage("Listening…");
    try {
      r.start();
    } catch (e) {
      fail(e);
    }
  }

  function toggle() {
    if (phase === "listening") return stopRef.current();
    if (phase === "working") return;
    if (canRecord()) void startRecording();
    else startRecognition();
  }

  const listening = phase === "listening";
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        disabled={disabled || phase === "working"}
        aria-label={listening ? "Stop recording" : "Speak your order"}
        aria-pressed={listening}
        className={`relative flex size-11 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
          listening ? "bg-danger text-white" : "text-muted hover:bg-chip hover:text-ink"
        }`}
      >
        {listening && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-danger/40" />}
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="relative">
          <rect x="6.5" y="2" width="5" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M4 8.5a5 5 0 0010 0M9 13.5V16" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      {phase !== "idle" && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute bottom-full left-0 z-20 mb-3 w-72 rounded-2xl border px-4 py-3 text-sm shadow-lg ${
            phase === "problem" ? "border-danger/40 bg-danger-soft" : "border-line bg-surface"
          }`}
        >
          <p className="flex items-center gap-2 font-medium">
            {listening && <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden />}
            {listening ? `Recording ${seconds}s` : phase === "working" ? "One moment" : "Voice input"}
          </p>
          <p className="mt-1 text-muted">{message}</p>
        </div>
      )}
    </div>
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
      className={`flex size-11 items-center justify-center rounded-full border transition ${on ? "border-accent bg-accent-soft text-accent-ink" : "border-line-strong bg-surface text-muted hover:border-accent hover:text-ink"}`}
    >
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        <path d="M3 7h3l4-3v10l-4-3H3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        {on ? (
          <path d="M12.5 6.5a3.5 3.5 0 010 5M14.5 4.5a6.3 6.3 0 010 9" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M12.5 7l3 4M15.5 7l-3 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
