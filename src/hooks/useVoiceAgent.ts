"use client";

import { useCallback, useEffect, useRef } from "react";
import { PipecatClient, type BotTTSTextData, type TranscriptData } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import {
  useVoiceStore,
  voiceLevels,
  type ConversationStage,
  type OnboardingAsk,
  type TranscriptLine,
  type TryOnSuggestion,
} from "@/store/voiceStore";
import { favKey, useUiStore } from "@/store/uiStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { productOf, useKioskStore } from "@/store/kioskStore";

export type { TranscriptLine, TryOnSuggestion, VoiceStatus } from "@/store/voiceStore";

/** Default endpoint for bot.py's SmallWebRTC offer route. */
const DEFAULT_OFFER_ENDPOINT = "http://localhost:7860/api/offer";

export type UseVoiceAgentOptions = {
  endpoint?: string;
  /**
   * Fired when the agent shows a frame. The try-on page uses this to put the
   * frame on the live face immediately — no navigation, the WebRTC session
   * and mic stay up.
   */
  onTryOnFrame?: (suggestion: TryOnSuggestion) => void;
};

/**
 * Mode and language are chosen per session through the offer URL: bot.py
 * reads the runner's session_id, "<text|voice>-<hi|en>-<uuid>" (the runner
 * drops the client's camelCase requestData). "-ask-" before the uuid: the
 * visit is starting, so it begins with the onboarding questions.
 */
function sessionEndpoint(endpoint: string, textMode: boolean): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const { lang, step } = useKioskStore.getState();
  const start = step === "ask" ? "ask-" : "";
  return `${endpoint}${endpoint.includes("?") ? "&" : "?"}session_id=${textMode ? "text" : "voice"}-${lang}-${start}${id}`;
}

/** Typed text waits at most this long for the greeting to finish. */
const PENDING_TEXT_MAX_WAIT_MS = 6000;

/** A frame the customer chose settles this long before the assistant is told. */
const FACE_SETTLE_MS = 400;
/** Then the assistant gets this long to turn to it before their message. */
const FACE_LEAD_MS = 150;

/** The product and colour on the face, or null (bare-faced, or a staff-only frame). */
function onFace(): { sku: string; variantId: string } | null {
  const { selectedFrameId, selectedVariantId } = useTryOnStore.getState();
  const product = productOf(selectedFrameId);
  return product && selectedVariantId ? { sku: product.sku, variantId: selectedVariantId } : null;
}

/** Words from successive TTS chunks: chunks carry no reliable spacing. */
function joinSpoken(prev: string, next: string): string {
  const t = next.trim();
  if (!t) return prev;
  if (!prev) return t;
  return /^[।,.!?…]/.test(t) ? prev + t : `${prev} ${t}`;
}

/**
 * Smoothed RMS meter on a MediaStreamTrack. Fast attack, slow release, so
 * the orb jumps with syllables and settles gently between them.
 */
function startMeter(ctx: AudioContext, track: MediaStreamTrack, key: "mic" | "bot"): () => void {
  const src = ctx.createMediaStreamSource(new MediaStream([track]));
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  let raf = 0;
  const tick = () => {
    an.getFloatTimeDomainData(buf);
    let ss = 0;
    for (let i = 0; i < buf.length; i++) ss += buf[i] * buf[i];
    // Speech RMS sits around 0.02–0.2; map to 0–1 on a soft curve.
    const level = Math.min(1, Math.sqrt(Math.sqrt(ss / buf.length)) * 1.6);
    const prev = voiceLevels[key];
    voiceLevels[key] = level > prev ? prev + (level - prev) * 0.6 : prev + (level - prev) * 0.08;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    src.disconnect();
    voiceLevels[key] = 0;
  };
}

/**
 * One voice session for the page. State lives in useVoiceStore so the orb,
 * captions and panel (different parts of the tree) all read the same call.
 * Mount once (VoiceSession).
 */
export function useVoiceAgent(options: UseVoiceAgentOptions = {}) {
  const endpoint =
    options.endpoint ??
    process.env.NEXT_PUBLIC_VOICE_AGENT_URL ??
    DEFAULT_OFFER_ENDPOINT;
  const onTryOnFrameRef = useRef(options.onTryOnFrame);
  onTryOnFrameRef.current = options.onTryOnFrame;
  const clientRef = useRef<PipecatClient | null>(null);
  const lineIdRef = useRef(0);
  const botLineIdRef = useRef<number | null>(null);
  const audioElsRef = useRef<HTMLAudioElement[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const metersRef = useRef<(() => void)[]>([]);
  /** Text typed before the session was ready (sent after the greeting). */
  const pendingTextRef = useRef<string | null>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The last touch made before the session was ready. */
  const pendingTellRef = useRef<[string, Record<string, unknown>] | null>(null);
  /** connect() resolved: the bot answered bot-ready and accepts send-text. */
  const botReadyRef = useRef(false);
  /**
   * The bot finished its first utterance (the greeting). It can finish
   * before the SDK's onConnected fires, so this is tracked on its own.
   */
  const greetedRef = useRef(false);

  const pushLine = useCallback((role: TranscriptLine["role"], text: string) => {
    const id = ++lineIdRef.current;
    useVoiceStore.setState((s) => ({ transcript: [...s.transcript, { id, role, text }] }));
    return id;
  }, []);

  /** "sku|variant" the assistant believes is on the face. */
  const faceKnownRef = useRef("");
  /**
   * Tell the assistant which frame the customer is wearing, if they changed
   * it themselves — so "I like this" means the one on the face.
   */
  const syncFace = useCallback((): boolean => {
    const face = onFace();
    const client = clientRef.current;
    if (!face || !client || !botReadyRef.current || !greetedRef.current) return false;
    const key = `${face.sku}|${face.variantId}`;
    if (key === faceKnownRef.current) return false;
    faceKnownRef.current = key;
    client.sendClientMessage("face", face);
    return true;
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useTryOnStore.subscribe((s, p) => {
      if (s.selectedFrameId === p.selectedFrameId && s.selectedVariantId === p.selectedVariantId) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        // The last reply was about the frame they just took off.
        if (syncFace() && useVoiceStore.getState().phase === "listening") useVoiceStore.setState({ botCaption: "" });
      }, FACE_SETTLE_MS);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [syncFace]);

  /** Hand typed text to the bot (RTVI send-text → context → LLM). */
  const deliverText = useCallback(async (client: PipecatClient, text: string) => {
    try {
      if (syncFace()) await new Promise((r) => setTimeout(r, FACE_LEAD_MS));
      await client.sendText(text);
    } catch (e) {
      useVoiceStore.setState((s) => ({
        errorMessage: e instanceof Error ? e.message : "Message not sent",
        phase: s.phase === "thinking" ? "listening" : s.phase,
      }));
    }
  }, [syncFace]);

  /**
   * Send text typed before the session was ready: once the bot is ready and
   * its greeting has finished (so the reply doesn't cut the greeting off), or
   * on `force` (the greeting never came).
   */
  const flushPending = useCallback((force = false) => {
    const text = pendingTextRef.current;
    const client = clientRef.current;
    if (!text || !client || !botReadyRef.current) return;
    if (!greetedRef.current && !force) return;
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = null;
    pendingTextRef.current = null;
    botLineIdRef.current = null;
    pushLine("user", text);
    // botCaption cleared: the greeting stops showing once their message is sent.
    useVoiceStore.setState({ phase: "thinking", userInterim: "", botCaption: "" });
    void deliverText(client, text);
  }, [deliverText, pushLine]);

  const releaseAudio = useCallback(() => {
    for (const el of audioElsRef.current) {
      el.srcObject = null;
      el.remove();
    }
    audioElsRef.current = [];
    for (const stop of metersRef.current) stop();
    metersRef.current = [];
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
  }, []);

  const meter = useCallback((track: MediaStreamTrack, key: "mic" | "bot") => {
    try {
      const ctx = (audioCtxRef.current ??= new AudioContext());
      void ctx.resume();
      metersRef.current.push(startMeter(ctx, track, key));
    } catch (e) {
      console.warn("[EyeNetra:voice] audio meter unavailable", e);
    }
  }, []);

  const connect = useCallback(async () => {
    if (clientRef.current) return;
    const set = useVoiceStore.setState;
    const textMode = useUiStore.getState().inputMode === "text";
    set({
      status: "connecting",
      // A message typed before connecting already shows "thinking".
      phase: pendingTextRef.current ? "thinking" : "connecting",
      errorMessage: null,
      // A message typed before connecting stays on screen until it is sent.
      userInterim: pendingTextRef.current ?? "",
      botCaption: "",
      stage: null,
      ask: null,
    });
    botLineIdRef.current = null;
    faceKnownRef.current = "";
    pendingTellRef.current = null;
    botReadyRef.current = false;
    greetedRef.current = false;

    const transport = new SmallWebRTCTransport();
    const client = new PipecatClient({
      transport,
      // Text mode never asks for the microphone.
      enableMic: !textMode,
      enableCam: false,
      callbacks: {
        onConnected: () => {
          set((s) => ({ status: "connected", phase: s.phase === "thinking" ? "thinking" : "listening" }));
          const mic = client.tracks().local.audio;
          if (mic) meter(mic, "mic");
        },
        onDisconnected: () => {
          clientRef.current = null;
          pendingTextRef.current = null;
          botReadyRef.current = false;
          releaseAudio();
          // A new session starts from the greeting: its quick replies too.
          set({ status: "idle", phase: "off", userInterim: "", stage: null, ask: null });
        },
        onError: (msg) => {
          const data = msg.data as Record<string, unknown> | string | undefined;
          const text =
            typeof data === "string"
              ? data
              : data?.error ?? data?.message ?? (data ? JSON.stringify(data) : null);
          const fatal = typeof data === "object" && data?.fatal === true;
          // Non-fatal pipeline errors (e.g. one LLM call failing) leave the
          // call, mic and audio up — keep "connected" so the UI doesn't lie.
          set((s) =>
            s.status === "connected" && !fatal
              ? { errorMessage: text ? String(text) : "Voice agent error" }
              : { errorMessage: text ? String(text) : "Voice agent error", status: "error", phase: "error" },
          );
        },
        // No mic in text mode: "user speaking" events there mean nothing
        // and would flip the phase (and the captions) mid-reply.
        onUserStartedSpeaking: () => {
          if (!textMode) set({ phase: "user" });
        },
        onUserStoppedSpeaking: () =>
          !textMode &&
          set((s) => (s.phase === "user" ? { phase: "thinking" } : {})),
        onBotStartedSpeaking: () => set({ phase: "speaking" }),
        onBotStoppedSpeaking: () => {
          set((s) => (s.phase === "speaking" ? { phase: "listening" } : {}));
          // A message typed while the greeting played goes out once it ends.
          greetedRef.current = true;
          flushPending();
        },
        // The bot's audio arrives as a remote WebRTC track — the transport
        // emits it but nothing plays it until we attach it to an <audio>.
        onTrackStarted: (track: MediaStreamTrack, participant) => {
          if (track.kind !== "audio" || participant?.local) return;
          const el = document.createElement("audio");
          el.autoplay = true;
          el.setAttribute("playsinline", "true");
          el.srcObject = new MediaStream([track]);
          audioElsRef.current.push(el);
          el.play().catch((e) =>
            set({ errorMessage: `Browser blocked audio playback: ${e.message}` }),
          );
          meter(track, "bot");
        },
        onTrackStopped: (track: MediaStreamTrack) => {
          audioElsRef.current = audioElsRef.current.filter((el) => {
            const ms = el.srcObject as MediaStream | null;
            if (ms?.getTracks().includes(track)) {
              el.srcObject = null;
              el.remove();
              return false;
            }
            return true;
          });
        },
        onUserTranscript: (data: TranscriptData) => {
          const text = data.text?.trim() ?? "";
          if (!data.final) {
            if (text) set({ userInterim: text });
            return;
          }
          set({ userInterim: "" });
          if (!text) return;
          // New customer turn — seal the bot's last reply.
          botLineIdRef.current = null;
          pushLine("user", text);
        },
        // What TTS actually speaks — includes the Flows fixed lines
        // (tts_say), which never pass through the LLM, so captions and
        // transcript follow the audio rather than the model's tokens.
        onBotTtsText: (data: BotTTSTextData) => {
          if (!data.text) return;
          if (botLineIdRef.current == null) {
            botLineIdRef.current = pushLine("bot", "");
            set({ botCaption: "" });
          }
          const lineId = botLineIdRef.current;
          set((s) => {
            const idx = s.transcript.findIndex((l) => l.id === lineId);
            const caption = joinSpoken(s.botCaption, data.text);
            if (idx < 0) return { botCaption: caption };
            const transcript = s.transcript.slice();
            transcript[idx] = { ...s.transcript[idx], text: joinSpoken(s.transcript[idx].text, data.text) };
            return { transcript, botCaption: caption };
          });
        },
        onServerMessage: (data: unknown) => {
          const msg = data as { kind?: string; sku?: string } | null;
          if (msg?.kind === "try_on_frame") {
            const suggestion = msg as TryOnSuggestion;
            faceKnownRef.current = `${suggestion.sku}|${suggestion.variantId}`;
            set((s) => ({
              suggestions: s.suggestions.some((x) => x.sku === suggestion.sku)
                ? s.suggestions.map((x) => (x.sku === suggestion.sku ? suggestion : x))
                : [...s.suggestions, suggestion],
              activeSku: suggestion.sku,
              dropSeq: s.dropSeq + 1,
            }));
            onTryOnFrameRef.current?.(suggestion);
          } else if (msg?.kind === "set_colour") {
            // Same frame, another colour. Put that frame on first if the
            // customer turned the dial away meanwhile (setFrame resets the colour).
            const { frameId, variantId, sku } = msg as { frameId?: string; variantId?: string; sku?: string };
            if (frameId && variantId) {
              faceKnownRef.current = `${sku}|${variantId}`;
              const tryOn = useTryOnStore.getState();
              if (tryOn.selectedFrameId !== frameId) tryOn.setFrame(frameId);
              useTryOnStore.getState().setVariant(variantId);
              // Remember it, so tapping this frame in the strip shows the new colour.
              set((s) => ({
                suggestions: s.suggestions.map((x) => (x.sku === sku ? { ...x, variantId } : x)),
              }));
            }
          } else if (msg?.kind === "liked" && msg.sku) {
            const sku = msg.sku;
            // Heart the combination on the face: this frame in this colour.
            const liked = msg as { frameId?: string | null; variantId?: string | null };
            const shown = useVoiceStore.getState().suggestions.find((x) => x.sku === sku);
            const frameId = liked.frameId ?? shown?.frameId;
            const variantId = liked.variantId ?? shown?.variantId;
            if (frameId && variantId) useUiStore.getState().addFavourites([favKey(frameId, variantId)]);
            set((s) => ({ likeSeq: s.likeSeq + 1 }));
          } else if (msg?.kind === "show_staff" || msg?.kind === "session_end") {
            // They want staff, or they're done: on to the picks, if any.
            if (useUiStore.getState().favourites.length)
              useKioskStore.getState().setView(msg.kind === "show_staff" ? "staff" : "picks");
          } else if (msg?.kind === "stage") {
            const { stage, name, ...ask } = msg as Partial<OnboardingAsk> & { stage?: string; name?: string | null };
            if (stage === "ask" && ask.question && ask.text) {
              const { question, text, options = [], typing = false } = ask;
              useKioskStore.setState({ name: name ?? "" });
              // The last answer is done with: this question's own words follow.
              set((s) => ({ stage, userInterim: "", botCaption: "", ask: {
                question, text, options, typing, seq: (s.ask?.seq ?? 0) + 1, after: s.transcript[s.transcript.length - 1]?.id ?? null,
              } }));
            } else if (stage) set({ stage: stage as ConversationStage });
          } else if (msg?.kind === "open_mirror") {
            // The questions are answered: camera on (TryOnStage).
            useKioskStore.setState({ step: "mirror", name: (msg as { name?: string | null }).name ?? "" });
            set({ ask: null, botCaption: "" });
          }
        },
      },
    });

    clientRef.current = client;
    try {
      await client.connect({
        webrtcRequestParams: { endpoint: sessionEndpoint(endpoint, textMode) },
      });
      botReadyRef.current = true;
      const held = pendingTellRef.current as [string, Record<string, unknown>] | null;
      if (held) client.sendClientMessage(held[0], held[1]);
      pendingTellRef.current = null;
      // Typed before connecting: send now if the greeting already finished,
      // else when it does — or after a short wait if it never comes.
      flushPending();
      if (pendingTextRef.current) {
        if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = setTimeout(() => flushPending(true), PENDING_TEXT_MAX_WAIT_MS);
      }
    } catch (e) {
      clientRef.current = null;
      pendingTextRef.current = null;
      releaseAudio();
      set({
        status: "error",
        phase: "error",
        errorMessage: e instanceof Error ? e.message : "Could not reach the voice agent",
      });
      try {
        await client.disconnect();
      } catch {
        // already failed — nothing to clean up
      }
    }
  }, [endpoint, meter, releaseAudio, pushLine, flushPending]);

  /**
   * A typed message or quick reply. Shown at once as the customer's line;
   * sent now if the session is up, else after connecting and the greeting.
   */
  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      const client = clientRef.current;
      if (client && botReadyRef.current && greetedRef.current && !pendingTextRef.current) {
        botLineIdRef.current = null; // seal the bot's previous reply
        pushLine("user", text);
        useVoiceStore.setState({ phase: "thinking", userInterim: "", botCaption: "", errorMessage: null });
        void deliverText(client, text);
        return;
      }
      // Not ready yet: show it as the customer's live line; it joins the
      // transcript when it is actually sent (after the greeting).
      pendingTextRef.current = text;
      useVoiceStore.setState({ phase: "thinking", userInterim: text, errorMessage: null });
      if (!client) void connect();
    },
    [connect, deliverText, pushLine],
  );

  const tell = useCallback((type: string, data: Record<string, unknown>) => {
    const client = clientRef.current;
    if (!client) return;
    if (botReadyRef.current) client.sendClientMessage(type, data);
    // The first question can be on screen, and touched, a moment before.
    else pendingTellRef.current = [type, data];
  }, []);

  const disconnect = useCallback(async () => {
    const client = clientRef.current;
    clientRef.current = null;
    pendingTextRef.current = null;
    botReadyRef.current = false;
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = null;
    releaseAudio();
    if (client) {
      try {
        await client.disconnect();
      } catch {
        // best-effort disconnect
      }
    }
    useVoiceStore.setState({ status: "idle", phase: "off", userInterim: "", stage: null, ask: null });
  }, [releaseAudio]);

  // Expose connect/disconnect/send to every component through the store.
  useEffect(() => {
    useVoiceStore.setState({
      connect: () => void connect(),
      disconnect: () => void disconnect(),
      send,
      tell,
    });
  }, [connect, disconnect, send, tell]);

  // Leave no live WebRTC connection (or held mic) behind on unmount.
  useEffect(() => {
    return () => {
      void clientRef.current?.disconnect();
      clientRef.current = null;
      releaseAudio();
    };
  }, [releaseAudio]);
}

/** End the conversation; the next tap starts a new one. */
export function restartAssistant() {
  useVoiceStore.getState().disconnect();
  resetVoiceSession();
}

/** Forget the conversation (shortlist, transcript, step). */
export function resetVoiceSession() {
  useVoiceStore.setState({
    transcript: [],
    suggestions: [],
    activeSku: null,
    userInterim: "",
    botCaption: "",
    errorMessage: null,
    phase: "off",
    stage: null,
    ask: null,
  });
}
