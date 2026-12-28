"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { LandmarkOverlay } from "@/components/LandmarkOverlay";
import { CaptureStudio } from "@/components/CaptureStudio";
import { WebcamFeed } from "@/components/WebcamFeed";
import { BrandMark, FramingHint } from "@/components/StageHints";
import { FrameWheel } from "@/components/FrameWheel";
import { PictureOverlay, VoiceStageOverlay } from "@/components/voice/VoiceStageOverlay";
import { IdleGuard } from "@/components/kiosk/IdleGuard";
import { PhoneScreen, PicksScreen, StaffScreen } from "@/components/kiosk/Picks";
import { CameraProblem } from "@/components/kiosk/CameraProblem";
import { Onboarding } from "@/components/kiosk/Onboarding";
import { Sky } from "@/components/kiosk/Sky";
import { useTrackingSession } from "@/hooks/useTrackingSession";
import { useLightEstimate } from "@/hooks/useLightEstimate";
import { useAutoFitCalibration } from "@/hooks/useAutoFitCalibration";
import { useEarTracking } from "@/hooks/useEarTracking";
import { useFitProfileHydration } from "@/hooks/useFitProfileHydration";
import { usePortrait } from "@/hooks/usePortrait";
import { useSky } from "@/hooks/useSky";
import { useWebcam } from "@/hooks/useWebcam";
import { detectCapabilities } from "@/lib/capabilities";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";

const TryOnCanvas = dynamic(
  () => import("@/components/TryOnCanvas").then((m) => m.TryOnCanvas),
  { ssr: false },
);

/**
 * The camera's window on the sky (rem = 16 px on a 1408 × 792 screen). Beside
 * it the dial, under it the assistant; upright the dial and the assistant are
 * both below. The dial's own sizes: FrameWheel.
 */
const WINDOW = {
  landscape: { left: "3rem", top: "3.25rem", w: "(100vw - 34rem)", h: "(100dvh - 14rem)" },
  portrait: { left: "2.5rem", top: "3.5rem", w: "(100vw - 5rem)", h: "(100dvh - 32.5rem)" },
};

/**
 * The kiosk's one screen: the live sky, and on it first the assistant's
 * questions (camera off), then the camera in its own window with the dial and
 * the assistant around it. The window shows the middle of the camera's
 * picture; the picture itself keeps the camera's shape, so landmarks ↔ pixels
 * stay 1:1. My picks, the number and the staff screen take its place.
 */
export function TryOnStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const { status, errorMessage, videoRef, start, stop } = useWebcam();
  const t = useStrings();
  const portrait = usePortrait();
  const sky = useSky();
  const view = useKioskStore((s) => s.view);
  const step = useKioskStore((s) => s.step);
  const capabilities = useTryOnStore((s) => s.capabilities);
  const setCapabilities = useTryOnStore((s) => s.setCapabilities);
  const setMobilePerfMode = useTryOnStore((s) => s.setMobilePerfMode);
  const trackingStatus = useTryOnStore((s) => s.trackingStatus);
  const videoWidth = useTryOnStore((s) => s.videoWidth);
  const videoHeight = useTryOnStore((s) => s.videoHeight);

  useEffect(() => {
    const caps = detectCapabilities();
    setCapabilities({ webgl2: caps.webgl2, camera: caps.camera });
    setMobilePerfMode(caps.preferMobilePerf);
  }, [setCapabilities, setMobilePerfMode]);

  // Apply ?frame=&variant= deep links (old /voice links). Reads
  // window.location directly instead of useSearchParams so the page needs
  // no Suspense boundary.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const frameId = params.get("frame");
    const variantId = params.get("variant");
    if (!frameId && !variantId) return;
    // setFrame before setVariant — setFrame resets the variant to default.
    if (frameId) useTryOnStore.getState().setFrame(frameId);
    if (variantId) useTryOnStore.getState().setVariant(variantId);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // The camera runs only while the mirror is open: on after the questions,
  // off again when the visit ends (also if it was still opening).
  const lastStep = useRef(step);
  useEffect(() => {
    const opened = step === "mirror" && lastStep.current !== "mirror";
    lastStep.current = step;
    if (opened) void start();
    else if (step !== "mirror" && status === "ready") stop();
  }, [step, status, start, stop]);

  useFitProfileHydration();
  useTrackingSession(videoRef, status === "ready");
  useLightEstimate(videoRef, status === "ready");
  useAutoFitCalibration(status === "ready");
  useEarTracking(status === "ready");

  const webglBlocked = capabilities && !capabilities.webgl2;
  // Match stage to camera aspect so landmarks ↔ pixels stay 1:1 (no cover crop).
  const stageAspect =
    videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 4 / 3;

  const win = WINDOW[portrait ? "portrait" : "landscape"];
  // 2 px over, so rounding never leaves a line at the window's edge.
  const coverW = `(max(${win.w}, ${win.h} * ${stageAspect}) + 2px)`;

  const mirrorOn = status === "ready" && !webglBlocked && step === "mirror";
  // Asked to open, nothing to see yet: the assistant stays on screen.
  const opening =
    step === "mirror" &&
    (status === "idle" || status === "requesting" ||
      (mirrorOn && (trackingStatus === "loading" || trackingStatus === "idle")));

  return (
    <>
      <CaptureStudio />
      <div
        className="kiosk relative h-[100dvh] w-full overflow-hidden bg-slate-800 text-zinc-100"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* One sky for the whole visit; it takes it easy while the camera runs. */}
        <Sky weather={sky.weather} minute={sky.minute} calm={status === "ready"} />

        {/* Fades in once there is something to see (no scaling: the 3D canvas
            measures itself on screen). */}
        <div
          className={`absolute inset-0 transition-opacity duration-700 ${
            step === "mirror" && !opening ? "" : "pointer-events-none opacity-0"
          }`}
        >
          {/* The camera's window, the assistant and the dial. They make room
              for the picks, the number and the staff screen; tracking goes on. */}
          <div className={`absolute inset-0 transition-opacity duration-300 ${view === "mirror" ? "" : "pointer-events-none opacity-0"}`}>
          {/* The camera's window. */}
          <div
            className={`absolute overflow-hidden rounded-[2rem] bg-zinc-900 shadow-[0_0.125rem_0.625rem_rgba(8,10,30,0.16)] ${mirrorOn ? "" : "invisible"}`}
            style={{ left: win.left, top: win.top, width: `calc(${win.w})`, height: `calc(${win.h})` }}
          >
            <div
              id="tryon-stage"
              ref={stageRef}
              className="absolute"
              style={{
                // Covers the window at the camera's own shape, centred.
                aspectRatio: `${stageAspect}`,
                width: `calc(${coverW})`,
                left: `calc((100% - ${coverW}) / 2)`,
                top: `calc((${win.h} - ${coverW} / ${stageAspect}) / 2)`,
              }}
            >
              {/* Always mounted so getUserMedia can attach before ready UI. */}
              <WebcamFeed
                videoRef={videoRef}
                className={`absolute inset-0 ${status === "ready" ? "" : "invisible"}`}
              />
              {mirrorOn ? (
                <>
                  <LandmarkOverlay />
                  <TryOnCanvas />
                </>
              ) : null}
            </div>
            {mirrorOn ? (
              <>
                <FramingHint />
                <PictureOverlay />
              </>
            ) : null}
            {/* A fine light edge, over the picture. */}
            <div className="pointer-events-none absolute inset-0 z-50 rounded-[inherit] ring-1 ring-inset ring-white/35" />
          </div>

          {mirrorOn ? (
            <>
              <VoiceStageOverlay />
              <FrameWheel />
            </>
          ) : null}
          </div>
          {mirrorOn ? (
            <>
              <BrandMark />
              {view === "picks" ? <PicksScreen /> : null}
              {view === "phone" ? <PhoneScreen /> : null}
              {view === "staff" ? <StaffScreen /> : null}
              <IdleGuard />
            </>
          ) : null}
        </div>

        {/* The mirror should be open: why it can't be. */}
        {step !== "mirror" || mirrorOn || opening ? null : (
          <>
            {status !== "ready" ? (
              <CameraProblem
                status={status as "denied" | "unsupported" | "error"}
                errorMessage={errorMessage}
                onRetry={() => void start()}
              />
            ) : (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-zinc-950/90 text-center">
                <h2 className="text-5xl font-semibold text-white">{t.no3d}</h2>
                <p className="text-2xl text-zinc-200">{t.askStaff}</p>
              </div>
            )}
            <BrandMark />
          </>
        )}
        <Onboarding opening={opening} sky={sky} />
      </div>
    </>
  );
}
