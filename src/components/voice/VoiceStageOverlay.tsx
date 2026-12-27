"use client";

import { useEffect, useRef, useState } from "react";
import { getFrameById } from "@/data/frames";
import { HeartIcon } from "@/components/kiosk/ui";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { useVoiceStore, type TryOnSuggestion } from "@/store/voiceStore";
import { useUiStore } from "@/store/uiStore";
import { TextComposer } from "./TextComposer";
import { VoiceCaptions } from "./VoiceCaptions";
import { VoiceOrb } from "./VoiceOrb";

/** Why a session failed, for the customer (the raw error is for staff). */
export function useFriendlyError(message: string | null): string {
  const { errors } = useStrings();
  const m = (message ?? "").toLowerCase();
  if (/notallowed|permission|denied/.test(m)) return errors.mic;
  if (/quota|credit|402|429|insufficient|payment|exhausted|rate/.test(m)) return errors.busy;
  if (/fetch|network|reach|offer|ice|timeout|timed out|connect/.test(m)) return errors.offline;
  return errors.other;
}

/** The assistant: a sphere at bottom-centre with its status label under it,
 *  slightly larger while idle (inviting a tap); captions sit just above. */
function VoicePresence({ attract }: { attract: boolean }) {
  const t = useStrings();
  const phase = useVoiceStore((s) => s.phase);
  const status = useVoiceStore((s) => s.status);
  const connect = useVoiceStore((s) => s.connect);
  const disconnect = useVoiceStore((s) => s.disconnect);
  const errorMessage = useVoiceStore((s) => s.errorMessage);
  const setInputMode = useUiStore((s) => s.setInputMode);
  const live = status === "connected" || status === "connecting";
  const failed = phase === "error";
  const reason = useFriendlyError(errorMessage);
  const label = failed ? `${reason} · ${t.phase.error}` : t.phase[phase];
  return (
    // Only what is seen takes touches: the box is as large as the orb before it
    // is scaled down, and upright the dial's colours are right above it.
    <div
      className="pointer-events-none absolute bottom-3 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center sm:bottom-4"
    >
      <div
        className={`relative origin-bottom transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          attract ? "scale-[0.65] sm:scale-[0.8]" : "scale-[0.55] sm:scale-[0.7]"
        }`}
      >
        {attract ? (
          <span className="orb-ping pointer-events-none absolute -inset-[10%] rounded-full border border-white/50" aria-hidden />
        ) : null}
        <button
          type="button"
          onClick={() => (live ? disconnect() : connect())}
          className="group pointer-events-auto relative block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          aria-label={live ? t.endChat : t.phase.off}
        >
          {/* Perf: the shader canvas animates at 60 fps inside one small
              square — the only per-frame UI work in the overlay. */}
          <VoiceOrb className="pointer-events-none block h-40 w-40 transition-transform duration-300 group-hover:scale-[1.03] group-active:scale-[0.97] sm:h-44 sm:w-44" />
          {phase === "off" ? (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="h-6 w-6 text-white/90 drop-shadow" fill="currentColor" aria-hidden>
                <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
              </svg>
            </span>
          ) : null}
        </button>
      </div>
      {label ? (
        <span
          className={`mt-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium shadow-sm backdrop-blur ${
            failed ? "bg-rose-50/90 text-rose-700" : "bg-white/75 text-zinc-700"
          }`}
        >
          {label}
        </span>
      ) : null}
      {failed ? (
        <button
          type="button"
          onClick={() => setInputMode("text")}
          className="pointer-events-auto mt-2 rounded-full bg-white/90 px-4 py-1.5 text-sm font-medium text-zinc-900 shadow-sm backdrop-blur transition hover:bg-white"
        >
          {t.typeInstead}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Talk or type — always available. Switching during a conversation ends the
 * session and starts one in the new mode (the shortlist and transcript stay).
 */
function InputModeToggle() {
  const t = useStrings();
  const inputMode = useUiStore((s) => s.inputMode);
  const setInputMode = useUiStore((s) => s.setInputMode);
  const switchTo = (mode: "voice" | "text") => {
    if (mode === useUiStore.getState().inputMode) return;
    const { status, disconnect, connect } = useVoiceStore.getState();
    const live = status === "connected" || status === "connecting";
    if (live) disconnect();
    setInputMode(mode);
    if (live) connect();
  };
  const opt = (mode: "voice" | "text", label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => switchTo(mode)}
      aria-pressed={inputMode === mode}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
        inputMode === mode ? "bg-white text-zinc-900 shadow-sm" : "text-white/85 hover:text-white"
      }`}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-50 flex rounded-full bg-black/35 p-1 backdrop-blur-md sm:bottom-4 sm:left-4">
      {opt(
        "voice",
        t.speak,
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
          <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
        </svg>,
      )}
      {opt(
        "text",
        t.type,
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" strokeLinecap="round" />
        </svg>,
      )}
    </div>
  );
}

/** Text mode: why the last session failed, above the message box. */
function TextModeError() {
  const t = useStrings();
  const phase = useVoiceStore((s) => s.phase);
  const errorMessage = useVoiceStore((s) => s.errorMessage);
  const reason = useFriendlyError(errorMessage);
  if (phase !== "error" && !errorMessage) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[7.5rem] z-50 flex justify-center px-3 sm:bottom-[8.5rem] portrait:bottom-[34rem]">
      <span
        className="rounded-full bg-rose-50/95 px-3 py-1 text-xs font-medium text-rose-700 shadow-sm"
      >
        {reason} · {t.sendAgain}
      </span>
    </div>
  );
}

/** Nonzero for `ms` after each bump of a counter — plays one-shot effects. */
function usePulse(seq: number, ms: number) {
  const [on, setOn] = useState(0);
  // Bumps from before this mount belong to an earlier customer.
  const atMount = useRef(seq);
  useEffect(() => {
    if (seq === atMount.current) return;
    setOn(seq);
    const id = setTimeout(() => setOn(0), ms);
    return () => clearTimeout(id);
  }, [seq, ms]);
  return on;
}

/** When the assistant shows a frame: a brief flash around the face. */
function FrameDrop() {
  const seq = usePulse(useVoiceStore((s) => s.dropSeq), 900);
  if (!seq) return null;
  return (
    <div
      key={`flash-${seq}`}
      className="face-flash pointer-events-none absolute left-1/2 top-[38%] z-30 h-[55%] w-[45%] portrait:top-[30%] portrait:h-[40%] portrait:w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
      style={{ boxShadow: "0 0 70px 26px rgba(255,255,255,0.45), inset 0 0 50px 18px rgba(255,255,255,0.30)" }}
    />
  );
}

/** One heart drifting up on "ye pasand hai". */
function LikeBurst() {
  const seq = usePulse(useVoiceStore((s) => s.likeSeq), 1500);
  if (!seq) return null;
  return (
    <div key={seq} className="pointer-events-none absolute left-1/2 top-[45%] z-40 portrait:top-[36%]">
      <HeartIcon className="like-float h-7 w-7 text-rose-400 drop-shadow" />
    </div>
  );
}

/** Put a frame the assistant shows on the live face. */
export function showSuggestionOnFace(s: TryOnSuggestion) {
  const store = useTryOnStore.getState();
  const frame = getFrameById(s.frameId);
  if (frame.id !== s.frameId) {
    console.warn(`[EyeNetra:voice] try_on_frame → unknown frame id ${s.frameId}`);
    return;
  }
  // setFrame before setVariant — setFrame resets the variant to default.
  store.setFrame(frame.id);
  if (frame.variants.some((v) => v.id === s.variantId)) store.setVariant(s.variantId);
  useVoiceStore.setState({ activeSku: s.sku });
}

/** Everything the voice assistant draws on top of the mirror. */
export function VoiceStageOverlay() {
  const phase = useVoiceStore((s) => s.phase);
  const hasHistory = useVoiceStore((s) => s.suggestions.length > 0);
  const textMode = useUiStore((s) => s.inputMode === "text");
  const onMirror = useKioskStore((s) => s.view === "mirror");
  const attract = phase === "off" && !hasHistory;
  return (
    <div className="pointer-events-none absolute inset-0 z-40 select-none">
      {/* Soft vignette so captions, strip and the controls stay legible. */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 to-transparent ${textMode ? "h-64 portrait:h-44" : "h-44"}`}
      />
      <FrameDrop />
      <LikeBurst />
      {/* My picks, the number and the staff screen say what to do themselves. */}
      {onMirror ? <VoiceCaptions /> : null}
      <InputModeToggle />
      {textMode ? (
        <>
          <TextModeError />
          <TextComposer />
        </>
      ) : (
        <VoicePresence attract={attract} />
      )}
    </div>
  );
}
