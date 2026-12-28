"use client";

import { useKioskStore, type Lang } from "@/store/kioskStore";

export function HeartIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.4 5.4 5.6 5.4c1.9 0 3.4 1 4.3 2.5L12 10.6l2.1-2.7c.9-1.5 2.4-2.5 4.3-2.5 3.2 0 5 3.2 3.4 6.4C19.5 16.1 12 21 12 21Z" />
    </svg>
  );
}

/** The mirror's buttons: `solid` like its quick replies, `quiet` like its talk/type switch. */
export function PillButton({
  onClick,
  tone,
  disabled = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  tone: "solid" | "quiet" | "dark" | "soft";
  children: React.ReactNode;
}) {
  const look = {
    solid: "bg-white/90 text-zinc-900 shadow-sm ring-1 ring-black/5",
    quiet: "bg-black/45 text-white ring-1 ring-white/20",
    // On a white card.
    dark: "bg-zinc-900 text-white",
    soft: "bg-zinc-900/[0.07] text-zinc-800",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 rounded-full disabled:opacity-40 px-5 py-2.5 text-base font-medium transition active:scale-[0.97] ${look}`}
    >
      {children}
    </button>
  );
}

/** Hindi / English: a small switch on the start screen. */
/** Bottom right, where someone standing at the screen can reach it. */
export function LanguageSwitch() {
  const lang = useKioskStore((s) => s.lang);
  const opts: [Lang, string][] = [
    ["hi", "हिंदी"],
    ["en", "English"],
  ];
  return (
    <div className="absolute bottom-6 right-6 z-50 flex rounded-full bg-black/35 p-1.5">
      {opts.map(([id, label]) => (
        <button
          key={id}
          type="button"
          lang={id}
          onClick={() => useKioskStore.setState({ lang: id })}
          aria-pressed={lang === id}
          className={`rounded-full px-6 py-3 text-lg font-medium transition ${
            lang === id ? "bg-white text-zinc-900 shadow-sm" : "text-white/85"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
