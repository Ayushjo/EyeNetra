"use client";

import { useEffect, useRef } from "react";
import { restartAssistant, useVoiceAgent } from "@/hooks/useVoiceAgent";
import { useVoiceStore } from "@/store/voiceStore";
import { useUiStore } from "@/store/uiStore";
import { sfx } from "@/lib/sfx";
import { showSuggestionOnFace } from "@/components/voice/VoiceStageOverlay";

/**
 * Runs the page's one voice session (mount once). The WebRTC call, mic, bot
 * audio and transcript stay alive while frames change on the live face: a
 * try_on_frame message from the agent selects the frame in the try-on store
 * directly — no navigation, no confirmation step.
 */
export function VoiceSession() {
  useVoiceAgent({ onTryOnFrame: showSuggestionOnFace });
  // Sound cues, from store transitions (one place, whatever caused them).
  useEffect(
    () =>
      useVoiceStore.subscribe((s, prev) => {
        if (s.status === "connected" && prev.status !== "connected") sfx.connect();
        if (s.status === "idle" && prev.status === "connected") sfx.end();
        if (s.dropSeq > prev.dropSeq) sfx.drop();
        if (s.likeSeq > prev.likeSeq) sfx.like();
      }),
    [],
  );
  return null;
}

/** The assistant's address, network, or key is wrong: said plainly for staff. */
function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (/notallowed|permission|denied/.test(m)) return "Microphone not allowed";
  if (/quota|credit|402|429|insufficient|payment|exhausted|rate/.test(m)) return "Assistant out of quota";
  if (/fetch|network|reach|offer|ice|timeout|timed out|connect/.test(m)) return "Assistant not reachable";
  return "Assistant error";
}

const STATUS_TEXT = { idle: "off", connecting: "connecting", connected: "on", error: "error" } as const;

/** Staff tools: the assistant's state and the full conversation. */
export function VoiceAgentPanel() {
  const status = useVoiceStore((s) => s.status);
  const errorMessage = useVoiceStore((s) => s.errorMessage);
  const transcript = useVoiceStore((s) => s.transcript);
  const inputMode = useUiStore((s) => s.inputMode);
  const setInputMode = useUiStore((s) => s.setInputMode);

  // Scroll the transcript box itself — scrollIntoView would scroll the page.
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [transcript]);

  return (
    <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-300">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="font-medium text-zinc-100">Assistant: {STATUS_TEXT[status]}</p>
        <label className="inline-flex items-center gap-2">
          Customers use
          <select
            value={inputMode}
            onChange={(e) => {
              restartAssistant();
              setInputMode(e.target.value as "voice" | "text");
            }}
            className="rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-200"
          >
            <option value="voice">Voice and touch</option>
            <option value="text">Touch only</option>
          </select>
        </label>
      </div>
      {errorMessage ? (
        <p className="text-rose-400">
          {friendlyError(errorMessage)} <span className="text-zinc-500">({errorMessage})</span>
        </p>
      ) : null}
      <div ref={boxRef} className="flex max-h-72 flex-col gap-2 overflow-y-auto">
        {transcript.length === 0 ? (
          <p className="text-zinc-500">The conversation shows here.</p>
        ) : (
          transcript.map((line) => (
            <p
              key={line.id}
              className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                line.role === "user"
                  ? "self-end bg-indigo-500/20 text-indigo-50"
                  : "self-start border border-zinc-800 bg-zinc-950 text-zinc-200"
              }`}
            >
              {line.text}
            </p>
          ))
        )}
      </div>
    </section>
  );
}
