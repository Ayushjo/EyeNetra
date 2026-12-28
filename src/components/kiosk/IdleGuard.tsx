"use client";

import { useEffect, useRef, useState } from "react";
import { PillButton } from "@/components/kiosk/ui";
import { resetVisit } from "@/lib/resetVisit";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { useUiStore } from "@/store/uiStore";
import { useVoiceStore } from "@/store/voiceStore";

/** Someone is there but hasn't touched or said anything. */
const QUIET_MS = 90_000;
/** Nobody in front of the camera. */
const EMPTY_MS = 20_000;
/** "Are you still there?" stays this long before the reset. */
const ASK_S = 15;

/**
 * Ends a visit nobody finished: asks "are you still there?", then resets for
 * the next customer. If it asked because the mirror was empty, someone coming
 * back into view is answer enough. Off in staff mode; the staff screen has
 * its own countdown.
 */
export function IdleGuard() {
  const t = useStrings();
  const [ask, setAsk] = useState<{ left: number; empty: boolean } | null>(null);
  const activeAt = useRef(0);
  const seenAt = useRef(0);

  useEffect(() => {
    const active = () => {
      activeAt.current = Date.now();
    };
    active();
    seenAt.current = Date.now();
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    // Talking counts too: every line of the conversation, either side.
    const unsub = useVoiceStore.subscribe((s, p) => {
      if (s.transcript !== p.transcript || s.userInterim !== p.userInterim) active();
    });

    const id = setInterval(() => {
      const now = Date.now();
      const { hasFace, trackingStatus } = useTryOnStore.getState();
      if (hasFace || trackingStatus !== "ready") seenAt.current = now;
      if (useUiStore.getState().staffMode || useKioskStore.getState().view === "staff") {
        activeAt.current = seenAt.current = now;
        setAsk(null);
        return;
      }
      const empty = now - Math.max(seenAt.current, activeAt.current) > EMPTY_MS;
      const quiet = now - activeAt.current > QUIET_MS;
      setAsk((a) => {
        if (!a) return empty || quiet ? { left: ASK_S, empty } : null;
        if (!empty && !quiet) return null;
        if (a.empty && hasFace) {
          activeAt.current = now;
          return null;
        }
        return { ...a, left: a.left - 1 };
      });
    }, 1000);
    return () => {
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      unsub();
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (ask && ask.left <= 0) resetVisit();
  }, [ask]);

  if (!ask) return null;
  return (
    <div
      className="absolute inset-0 z-[70] flex items-center justify-center bg-zinc-950/50"
      role="alertdialog"
      aria-label={t.stillThere}
      // Any touch means yes (window pointerdown marks them active).
      onClick={() => setAsk(null)}
    >
      <div className="flex flex-col items-center gap-5 rounded-3xl bg-white/90 px-10 py-8 text-center text-zinc-900 shadow-[0_8px_28px_rgba(0,0,0,0.35)] ring-1 ring-white">
        <h2 className="text-2xl font-semibold leading-tight">{t.stillThere}</h2>
        <div className="flex gap-3">
          <PillButton tone="soft" onClick={resetVisit}>
            {t.startOver}
          </PillButton>
          <PillButton tone="dark" onClick={() => setAsk(null)}>
            {t.yesContinue}
          </PillButton>
        </div>
        <p className="text-sm tabular-nums text-zinc-500">{t.resetsIn(Math.max(0, ask.left))}</p>
      </div>
    </div>
  );
}
