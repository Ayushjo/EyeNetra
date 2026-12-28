"use client";

import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/StageHints";
import { isBrightSky } from "@/components/kiosk/Sky";
import { LanguageSwitch } from "@/components/kiosk/ui";
import { VoiceOrb } from "@/components/voice/VoiceOrb";
import { useFriendlyError } from "@/components/voice/VoiceStageOverlay";
import type { useSky } from "@/hooks/useSky";
import { dayPart, skyKind } from "@/lib/sky";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useUiStore } from "@/store/uiStore";
import { useVoiceStore, voiceLevels } from "@/store/voiceStore";

/** Someone chose English and walked off: back to Hindi for the next person. */
const LANG_RESET_MS = 60_000;
/** Silence before the question is asked once more, then before the frames simply open. */
const SILENCE_MS = { voice: 12_000, text: 25_000 };
/** The name on screen, and nobody says it is wrong: it is right. */
const NAME_OK_MS = 6_000;
/** Sound at the microphone is someone answering (it idles near 0.3), so it isn't silence yet… */
const MIC_BUSY = 0.45;
/** …but a noisy shop doesn't keep an empty screen asking for ever. */
const SILENCE_MAX_MS = 40_000;
/** No first question by now: the assistant isn't coming. */
const STUCK_MS = 15_000;
/** A touch waits this long for the next question before it can be made again. */
const TAP_MS = 4_000;
const FADE_MS = 700;

const PILL =
  "shrink-0 rounded-full px-7 py-3.5 text-xl font-medium transition active:scale-[0.97] disabled:opacity-50";
const SOLID = `${PILL} bg-white/90 text-zinc-900 shadow-sm ring-1 ring-black/5 [text-shadow:none]`;

/** Is the caption (so far) this question, and not something else the assistant said? */
function isPartOf(caption: string, question: string): boolean {
  const words = (s: string) => s.toLowerCase().split(/[\s।,.!?:—-]+/).filter(Boolean);
  const said = words(caption);
  const asked = new Set(words(question));
  return said.filter((w) => asked.has(w)).length >= said.length * 0.7;
}

/** The name we heard, to confirm or correct; empty when we heard none. */
function NameField({ heard, onName, onTyping }: { heard: string; onName: (name: string) => void; onTyping: (name: string) => void }) {
  const t = useStrings();
  const [name, setName] = useState(heard);
  return (
    <form
      className="flex items-center gap-2 rounded-full [text-shadow:none] bg-white/90 p-1.5 shadow-sm ring-1 ring-black/5"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onName(name.trim());
      }}
    >
      <input
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          onTyping(e.target.value);
        }}
        maxLength={24}
        autoComplete="off"
        enterKeyHint="done"
        aria-label={t.typeName}
        placeholder={t.typeName}
        className="w-64 bg-transparent px-5 py-2 text-xl text-zinc-900 outline-none placeholder:text-zinc-500"
      />
      <button
        type="submit"
        disabled={!name.trim()}
        className="shrink-0 rounded-full bg-zinc-900 px-6 py-2.5 text-lg font-medium text-white transition active:scale-[0.97] disabled:opacity-35"
      >
        {heard && name === heard ? t.nameRight : t.next}
      </button>
    </form>
  );
}

/**
 * Before the mirror: one touch, then the assistant asks up to four questions
 * (voice_agent/flow.py decides which). Everything can be answered by voice or
 * by touch, and skipped. The camera stays off until they are done.
 * The sky behind it is the screen's own (TryOnStage) and stays.
 * `opening`: they are, and the mirror isn't ready to be seen yet.
 */
export function Onboarding({ opening, sky }: { opening: boolean; sky: ReturnType<typeof useSky> }) {
  const t = useStrings();
  const step = useKioskStore((s) => s.step);
  const lang = useKioskStore((s) => s.lang);
  const ask = useVoiceStore((s) => s.ask);
  const name = useKioskStore((s) => s.name);
  const phase = useVoiceStore((s) => s.phase);
  const userInterim = useVoiceStore((s) => s.userInterim);
  const botCaption = useVoiceStore((s) => s.botCaption);
  const lastLine = useVoiceStore((s) => s.transcript[s.transcript.length - 1]);
  const errorMessage = useVoiceStore((s) => s.errorMessage);
  const inputMode = useUiStore((s) => s.inputMode);
  const reason = useFriendlyError(errorMessage);
  const { weather, minute, known } = sky;
  const bright = isBrightSky(minute, weather);

  // Stays a moment longer to fade into the mirror.
  const shown = step !== "mirror" || opening;
  const [mounted, setMounted] = useState(true);
  useEffect(() => {
    if (shown) return setMounted(true);
    const id = setTimeout(() => setMounted(false), FADE_MS);
    return () => clearTimeout(id);
  }, [shown]);

  useEffect(() => {
    if (step !== "start" || lang === "hi") return;
    const id = setTimeout(() => useKioskStore.setState({ lang: "hi" }), LANG_RESET_MS);
    return () => clearTimeout(id);
  }, [step, lang]);

  const [stuck, setStuck] = useState(false);
  const waiting = step === "ask" && !ask;
  useEffect(() => {
    setStuck(false);
    if (!waiting) return;
    const id = setTimeout(() => setStuck(true), STUCK_MS);
    return () => clearTimeout(id);
  }, [waiting, phase]);
  const broken = step === "ask" && (phase === "error" || phase === "off" || stuck);

  // A touch: the answers rest until the next question comes.
  const [tapped, setTapped] = useState<number | null>(null);
  const seq = ask?.seq ?? 0;
  const busy = tapped === seq;
  useEffect(() => {
    if (tapped === null) return;
    const id = setTimeout(() => setTapped(null), TAP_MS);
    return () => clearTimeout(id);
  }, [tapped]);
  const tell = (what: "answer" | "skip" | "back" | "show" | "again", value?: string) => {
    if (!ask) return;
    if (what !== "again") setTapped(seq);
    useVoiceStore.getState().tell("onboarding", { do: what, question: ask.question, value });
  };
  const tellRef = useRef(tell);
  tellRef.current = tell;

  // Nobody answers: ask once more, then stop asking and show the frames.
  const [typed, setTyped] = useState<{ seq: number; name: string } | null>(null);
  const repeated = useRef<string | null>(null);
  const question = ask?.question ?? null;
  useEffect(() => {
    if (step !== "ask" || !question || phase !== "listening") return;
    const checking = question === "name_check";
    const correcting = typed?.seq === seq; // mid-word is not silence
    const patience = correcting ? SILENCE_MS.text : checking ? NAME_OK_MS : SILENCE_MS[inputMode];
    const since = Date.now();
    let quietSince = since;
    const id = setInterval(() => {
      const now = Date.now();
      if (inputMode === "voice" && voiceLevels.mic > MIC_BUSY) quietSince = now;
      if (now - quietSince < patience && now - since < SILENCE_MAX_MS) return;
      clearInterval(id);
      if (checking) return tellRef.current("answer", (correcting && typed.name.trim()) || useKioskStore.getState().name);
      const again = repeated.current !== question;
      repeated.current = question;
      tellRef.current(again ? "again" : "show");
    }, 200);
    return () => clearInterval(id);
  }, [step, question, seq, phase, userInterim, typed, inputMode]);
  useEffect(() => {
    if (step === "start") repeated.current = null;
  }, [step]);

  if (!mounted) return null;

  const start = () => {
    useKioskStore.setState({ step: "ask" });
    useVoiceStore.getState().connect();
  };
  const byTouch = () => {
    useVoiceStore.getState().disconnect();
    useUiStore.getState().setInputMode("text");
    useVoiceStore.getState().connect();
  };

  const kind = skyKind(weather);
  const part = dayPart(minute, weather);
  const heard = userInterim || (phase === "thinking" && lastLine?.role === "user" && lastLine.id !== ask?.after ? lastLine.text : "");
  const aside = ask && botCaption && !isPartOf(botCaption, ask.text) ? botCaption : "";
  const headline =
    step === "start" ? t.welcomeTitle
    : step === "mirror" ? botCaption || t.openingMirror
    : broken ? (phase === "error" ? reason : t.errors.offline)
    : ask?.text ?? t.oneMoment;

  const ink = bright ? "text-zinc-900" : "text-white [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]";
  const soft = bright ? "text-zinc-700" : "text-white/80";
  const quiet = `${PILL} ${bright ? "bg-zinc-900/10 text-zinc-900" : "bg-black/30 text-white ring-1 ring-white/20"}`;

  return (
    <div
      className={`absolute inset-0 z-[65] overflow-hidden transition-opacity ${shown ? "opacity-100" : "pointer-events-none opacity-0"}`}
      style={{ transitionDuration: shown ? "0ms" : `${FADE_MS}ms` }}
    >
      <div className={`absolute inset-0 flex flex-col items-center px-8 text-center ${ink}`}>
        {/* The assistant keeps its place; only the words under it change. */}
        <VoiceOrb className="mt-[3.5rem] block portrait:mt-[17rem] h-[21rem] w-[21rem] shrink-0" look={step === "start" ? "listening" : undefined} />
        <p className={`h-6 shrink-0 text-base ${soft}`} aria-live="polite">
          {step === "start"
            ? `${t.dayPart[part]}${known ? ` · ${Math.round(weather.tempC)}° ${t.sky[kind](part)}` : ""}`
            : broken || step === "mirror" || (inputMode === "text" && phase !== "thinking") ? null : t.phase[phase]}
        </p>
        <h1
          key={`${step}-${seq}-${broken}`}
          className="hint-in mt-3 max-w-[62rem] text-[2.6rem] font-semibold leading-tight tracking-tight text-balance"
          aria-live="polite"
        >
          {headline}
        </h1>

        {step === "start" ? (
          <span className="mt-8 rounded-full bg-white px-12 py-5 text-2xl font-semibold text-zinc-900 shadow-lg [text-shadow:none]">{t.touchToStart}</span>
        ) : null}

        {step === "ask" && !broken && ask ? (
          <>
            <div key={seq} className="hint-in mt-8 flex max-w-[70rem] flex-wrap items-center justify-center gap-3">
              {ask.typing ? (
                <NameField
                  heard={ask.question === "name_check" ? name : ""}
                  onName={(n) => tell("answer", n)}
                  onTyping={(n) => setTyped({ seq, name: n })}
                />
              ) : null}
              {ask.options.map((o) => (
                <button key={o.id} type="button" disabled={busy} onClick={() => tell("answer", o.id)} className={SOLID}>
                  {o.label}
                </button>
              ))}
              {ask.question === "name_check" ? (
                <button type="button" disabled={busy} onClick={() => tell("back")} className={quiet}>
                  {t.sayAgain}
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => tell("skip")} className={quiet}>
                  {t.skip}
                </button>
              )}
            </div>
            {/* What we heard, or an answer to something they asked. */}
            <p className={`mt-6 line-clamp-2 max-w-[56rem] text-xl ${heard ? "italic" : ""} ${soft}`}>{heard || aside}</p>
          </>
        ) : null}

        {broken ? (
          <div className="mt-8 flex gap-3">
            <button type="button" onClick={byTouch} className={SOLID}>
              {inputMode === "voice" ? t.answerByTouch : t.tryAgain}
            </button>
            <button type="button" onClick={() => useKioskStore.setState({ step: "mirror" })} className={quiet}>
              {t.justShow}
            </button>
          </div>
        ) : null}

        {step === "start" ? (
          <p className={`absolute inset-x-8 bottom-6 text-sm text-balance portrait:bottom-[8rem] ${soft}`}>
            {inputMode === "voice" ? `${t.micNotice} ` : null}
            {t.cameraNotice}
          </p>
        ) : null}
      </div>

      {step === "start" ? (
        <>
          <button type="button" onClick={start} aria-label={t.touchToStart} className="absolute inset-0" />
          <LanguageSwitch />
        </>
      ) : null}
      {step === "ask" && !broken && ask ? (
        <div className="absolute inset-x-6 bottom-6 flex justify-between">
          {ask.question === "name" || ask.question === "name_check" ? (
            <span />
          ) : (
            <button type="button" disabled={busy} onClick={() => tell("back")} className={quiet}>
              ‹ {t.back}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => tell("show")} className={quiet}>
            {t.justShow}
          </button>
        </div>
      ) : null}
      <BrandMark />
    </div>
  );
}
