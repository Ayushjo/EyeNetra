"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { LandmarkOverlay } from "@/components/LandmarkOverlay";
import { CaptureStudio } from "@/components/CaptureStudio";
import { WebcamFeed } from "@/components/WebcamFeed";
import { BrandMark, FramingHint } from "@/components/StageHints";
import { FrameWheel } from "@/components/FrameWheel";
import { VoiceStageOverlay } from "@/components/voice/VoiceStageOverlay";
import { IdleGuard } from "@/components/kiosk/IdleGuard";
import { PhoneScreen, PicksScreen, StaffScreen } from "@/components/kiosk/Picks";
import { CameraProblem } from "@/components/kiosk/CameraProblem";
import { Onboarding } from "@/components/kiosk/Onboarding";
import { useTrackingSession } from "@/hooks/useTrackingSession";
import { useLightEstimate } from "@/hooks/useLightEstimate";
import { useAutoFitCalibration } from "@/hooks/useAutoFitCalibration";
import { useEarTracking } from "@/hooks/useEarTracking";
import { useFitProfileHydration } from "@/hooks/useFitProfileHydration";
import { usePortrait } from "@/hooks/usePortrait";
import { useWebcam } from "@/hooks/useWebcam";
import { detectCapabilities } from "@/lib/capabilities";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";

const TryOnCanvas = dynamic(
  () => import("@/components/TryOnCanvas").then((m) => m.TryOnCanvas),
  { ssr: false },
);

/** Upright: the mirror's height, down to behind the dial's rim (FrameWheel). */
const MIRROR_H = "(100dvh - 21rem)";

/**
 * The mirror: camera, glasses, the dial and the assistant, as large as the
 * screen allows at the camera's aspect ratio (landmarks ↔ pixels stay 1:1 —
 * the picture itself is never cropped). On an upright screen the mirror is the
 * upper part and shows the middle of that picture, which runs out past both
 * sides; the dial and the assistant are below. My picks, the staff screen and the idle
 * question open over it. The assistant's questions come first and cover the
 * whole screen; the camera is off until they are done.
 */
export function TryOnStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const { status, errorMessage, videoRef, start, stop } = useWebcam();
  const t = useStrings();
  const portrait = usePortrait();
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

  const coverW = `max(100vw - 2rem, ${MIRROR_H} * ${stageAspect})`;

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
        className="kiosk relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-zinc-950 p-4 text-zinc-100"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="relative overflow-hidden rounded-3xl bg-zinc-900 shadow-2xl ring-1 ring-white/10"
          style={
            portrait
              ? { width: "100%", height: "100%" }
              : {
                  aspectRatio: `${stageAspect}`,
                  // As large as the screen allows: full width, or full height (less
                  // the padding) — whichever binds first.
                  width: `min(100%, calc((100dvh - 2rem) * ${stageAspect}))`,
                }
          }
        >
          {/* The window onto the picture: all of it, or upright its middle. */}
          <div
            className={`absolute inset-x-0 top-0 overflow-hidden ${portrait ? "" : "bottom-0"}`}
            style={portrait ? { height: `calc(${MIRROR_H})` } : undefined}
          >
            <div
              id="tryon-stage"
              ref={stageRef}
              className={portrait ? "absolute" : "absolute inset-0"}
              style={
                portrait
                  ? {
                      // Covers the window at the camera's own shape, centred.
                      aspectRatio: `${stageAspect}`,
                      width: coverW,
                      left: `calc((100% - ${coverW}) / 2)`,
                      top: `calc((${MIRROR_H} - ${coverW} / ${stageAspect}) / 2)`,
                    }
                  : undefined
              }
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
          </div>
          {/* Upright: the picture fades out under the dial. Reaches just past
              its end, so no line shows there. */}
          {portrait ? (
            <div
              className="pointer-events-none absolute inset-x-0 z-30 bg-gradient-to-t from-zinc-900 from-10% to-transparent"
              style={{ top: `calc(${MIRROR_H} - 6.5rem)`, height: "6.75rem" }}
            />
          ) : null}

          {mirrorOn ? (
            <>
              <FramingHint />
              <VoiceStageOverlay />
              {/* Out of sight behind the picks, whose cards look like its own. */}
              <div className={`contents ${view === "mirror" ? "" : "invisible"}`}>
                <FrameWheel />
              </div>
              {trackingStatus === "loading" ? (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
                  <div className="flex items-center gap-3 rounded-full bg-white/90 px-5 py-2.5 text-sm font-medium text-zinc-800 shadow-lg">
                    <span className="typing-dot h-2 w-2 rounded-full bg-zinc-500" aria-hidden />
                    {t.preparing}
                  </div>
                </div>
              ) : null}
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
        <Onboarding opening={opening} />
      </div>
    </>
  );
}
