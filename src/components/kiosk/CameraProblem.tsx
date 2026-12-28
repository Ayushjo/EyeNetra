"use client";

import type { WebcamStatus } from "@/hooks/useWebcam";
import { useStrings } from "@/lib/strings";
import { useUiStore } from "@/store/uiStore";

/** The questions are done but the camera can't open: why, and another try. */
export function CameraProblem({
  status,
  errorMessage,
  onRetry,
}: {
  status: Exclude<WebcamStatus, "ready" | "idle" | "requesting">;
  errorMessage: string | null;
  onRetry: () => void;
}) {
  const t = useStrings();
  const staffMode = useUiStore((s) => s.staffMode);
  const c = t.camera[status];
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-[1.2rem] bg-[radial-gradient(ellipse_at_top,#3f3f46_0%,#18181b_55%,#09090b_100%)] p-[2rem] text-center text-white"
      role="status"
    >
      <h2 className="text-[3.2rem] font-semibold leading-tight">{c.title}</h2>
      <p className="text-[1.7rem] text-zinc-200">{c.body}</p>
      {status === "denied" || status === "error" ? (
        <button
          type="button"
          onClick={onRetry}
          className="h-[4.2rem] shrink-0 rounded-[1.1rem] bg-white px-[2rem] text-[1.35rem] font-semibold text-zinc-900 active:bg-zinc-200"
        >
          {t.tryAgain}
        </button>
      ) : null}
      {/* The technical reason, for whoever fixes it. */}
      {staffMode && errorMessage ? <p className="text-[1rem] text-zinc-400">{errorMessage}</p> : null}
    </div>
  );
}
