"use client";

import { useEffect, useMemo, useState } from "react";
import { FRAMES } from "@/data/frames";
import { formatRupees, type Product } from "@/data/products";
import { FramePreviews } from "@/components/kiosk/FramePreviews";
import { HeartIcon, PillButton } from "@/components/kiosk/ui";
import { resetVisit } from "@/lib/resetVisit";
import { usePortrait } from "@/hooks/usePortrait";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { useVoiceStore } from "@/store/voiceStore";
import { parseFavKey, useUiStore } from "@/store/uiStore";

/** How long the staff screen stays before the next customer's welcome. */
const STAFF_SCREEN_S = 90;

/** 1rem in px, following the TV. */
function useRem() {
  const [rem, setRem] = useState(0);
  useEffect(() => {
    const read = () => setRem(parseFloat(getComputedStyle(document.documentElement).fontSize));
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return rem;
}

function usePicks(products: Product[]) {
  const favourites = useUiStore((s) => s.favourites);
  return useMemo(
    () =>
      favourites.flatMap((key) => {
        const { frameId, variantId } = parseFavKey(key);
        const frame = FRAMES.find((f) => f.id === frameId);
        const variant = frame?.variants.find((v) => v.id === variantId);
        if (!frame || !variant) return [];
        return [{ key, frame, variant, product: products.find((p) => p.frameId === frameId) ?? null }];
      }),
    [favourites, products],
  );
}

/** Card, frame picture and gap sizes (rem): the dial's selected card. */
const CARD_W = 18.5;
const FRAME_W = 7;
const GAP = 0.75;
/** Cards beside each other, and rows on screen before they scroll. */
const GRID = { landscape: { cols: 3, rows: 4 }, portrait: { cols: 2, rows: 7 } };

/**
 * The hearted frames, on the same white card as the dial's selected frame:
 * tap one to wear it, tap its heart to drop it. `codes` is the staff's list:
 * product codes instead of buttons.
 */
function PickCards({ codes }: { codes: boolean }) {
  const t = useStrings();
  const rem = useRem();
  const products = useKioskStore((s) => s.products);
  const picks = usePicks(products);
  const grid = GRID[usePortrait() ? "portrait" : "landscape"];
  const cols = picks.length === 4 ? 2 : Math.min(grid.cols, picks.length);
  const cardH = codes ? 6.75 : 6;
  const heightOf = (rows: number) => rows * (cardH + GAP) - GAP;
  const W = (cols * (CARD_W + GAP) - GAP) * rem;
  const H = heightOf(Math.ceil(picks.length / cols)) * rem;
  const at = (i: number) => ({
    left: (i % cols) * (CARD_W + GAP) * rem,
    top: Math.floor(i / cols) * (cardH + GAP) * rem,
  });
  /** Centre of the frame picture on card i. */
  const frameAt = (i: number) => ({
    x: at(i).left + (0.9 + FRAME_W / 2) * rem,
    y: at(i).top + (cardH / 2) * rem,
  });
  const wear = (frameId: string, variantId: string) => {
    const s = useTryOnStore.getState();
    s.setFrame(frameId);
    s.setVariant(variantId);
    useKioskStore.getState().setView("mirror");
  };
  if (!rem || !picks.length) return null;
  const w = FRAME_W * rem;
  return (
    <div
      className="shrink-0 touch-pan-y overflow-y-auto overflow-x-hidden rounded-2xl [scrollbar-width:none]"
      // Half a card more when there are too many: it shows that they scroll.
      style={{ maxHeight: `${heightOf(grid.rows) + (picks.length > grid.rows * grid.cols ? cardH / 2 : 0)}rem` }}
    >
      <div className="relative" style={{ width: W, height: H }}>
        {picks.map(({ key, frame, variant, product }, i) => {
          const name = product?.name ?? frame.name;
          const { x, y } = frameAt(i);
          const inside = (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- the dial's frame shadow (see FrameWheel) */}
              <img
                src="/images/frame-shadow-dark.png"
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  left: x - at(i).left - (w * 400) / 720,
                  top: y - at(i).top - w * 0.08 - (w * 40) / 720,
                  width: (w * 800) / 720,
                  height: (w * 380) / 720,
                }}
              />
              <span className="relative flex min-w-0 flex-col gap-0.5" style={{ marginLeft: `${FRAME_W + 1.5}rem` }}>
                <span className="line-clamp-2 pr-6 text-[0.9375rem] font-semibold leading-tight">{name}</span>
                <span className="truncate text-xs leading-snug text-zinc-500">
                  {product ? `${product.brand} · ${formatRupees(product.price)}` : null}
                </span>
                <span className="truncate text-xs leading-snug text-zinc-500">{variant.name}</span>
                {codes && product ? <span className="text-sm font-semibold leading-snug">{product.sku}</span> : null}
              </span>
            </>
          );
          const card = "flex h-full w-full items-center rounded-2xl bg-white/90 pr-3 text-left text-zinc-900 ring-1 ring-white";
          return (
            <div key={key} className="absolute" style={{ ...at(i), width: CARD_W * rem, height: cardH * rem }}>
              {codes ? (
                <div className={card}>{inside}</div>
              ) : (
                <>
                  <button type="button" onClick={() => wear(frame.id, variant.id)} className={`${card} active:bg-white`}>
                    {inside}
                  </button>
                  <button
                    type="button"
                    onClick={() => useUiStore.getState().toggleFavourite(key)}
                    aria-label={`${t.remove}: ${name}, ${variant.name}`}
                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full transition-transform before:absolute before:-inset-2.5 active:scale-90"
                  >
                    <HeartIcon className="h-[1.125rem] w-[1.125rem] text-rose-500" />
                  </button>
                </>
              )}
            </div>
          );
        })}
        <FramePreviews
          W={W}
          H={H}
          items={picks.map(({ key, frame, variant }, i) => ({ key, frame, variant, ...frameAt(i), width: w }))}
        />
      </div>
    </div>
  );
}

/** A step over the mirror, which stays in view behind it. */
const SCREEN = "absolute inset-0 z-[60] flex flex-col items-center justify-center gap-6 p-6 text-center text-white";

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-2xl font-semibold leading-tight">{title}</h2>
      <p className="text-base text-white/80">{body}</p>
    </div>
  );
}

/** My picks: the hearted frames over the mirror. Tap one to wear it again. */
export function PicksScreen() {
  const t = useStrings();
  const setView = useKioskStore((s) => s.setView);
  const any = useUiStore((s) => s.favourites.length > 0);
  return (
    <div className={`${SCREEN} bg-zinc-950/65`} role="dialog" aria-label={t.yourPicks}>
      <Heading title={any ? t.yourPicks : t.noPicks} body={any ? t.tapToWear : t.noPicksBody} />
      <PickCards codes={false} />
      <div className="flex gap-3">
        <PillButton tone={any ? "quiet" : "solid"} onClick={() => setView("mirror")}>
          {t.keepLooking}
        </PillButton>
        {any ? (
          <PillButton tone="solid" onClick={() => setView("staff")}>
            {t.showStaff}
          </PillButton>
        ) : null}
      </div>
    </div>
  );
}

/** An Indian mobile number. */
const isMobile = (n: string) => /^[6-9]\d{9}$/.test(n);
const spaced = (n: string) => (n.length > 5 ? `${n.slice(0, 5)} ${n.slice(5)}` : n);

/**
 * After choosing, once a visit: their WhatsApp number, typed (not spoken: a
 * shop is no place to say it aloud, and typed it never reaches the speech
 * or language services). Nothing is sent or stored yet; it only shows on the
 * staff screen. Connecting WhatsApp: docs/onboarding.md.
 */
export function PhoneScreen() {
  const t = useStrings();
  const setView = useKioskStore((s) => s.setView);
  const [digits, setDigits] = useState("");
  useEffect(() => useVoiceStore.getState().tell("phone_asked", {}), []);
  const press = (k: string) =>
    setDigits((d) => (k === "⌫" ? d.slice(0, -1) : d.length < 10 ? d + k : d));
  const done = () => {
    useKioskStore.setState({ phone: digits });
    setView("staff");
  };
  return (
    <div className={`${SCREEN} bg-zinc-950/75`} role="dialog" aria-label={t.phoneTitle}>
      <Heading title={t.phoneTitle} body={t.phoneBody} />
      <p className="flex h-16 w-[22rem] items-center justify-center gap-3 rounded-full bg-white/90 text-3xl font-semibold tabular-nums text-zinc-900" aria-live="polite">
        <span className="text-zinc-500">+91</span>
        <span className="min-w-[11.5rem] text-left">{spaced(digits)}</span>
      </p>
      <div className="grid grid-cols-3 gap-2.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k) =>
          k ? (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              aria-label={k === "⌫" ? t.erase : k}
              className="h-14 w-[6.9rem] rounded-full bg-black/45 text-2xl font-medium text-white ring-1 ring-white/20 transition active:scale-[0.97] active:bg-white/25"
            >
              {k}
            </button>
          ) : (
            <span key="gap" />
          ),
        )}
      </div>
      {digits.length === 10 && !isMobile(digits) ? <p className="text-base text-rose-200">{t.phoneWrong}</p> : null}
      <div className="flex gap-3">
        <PillButton tone="quiet" onClick={() => setView("staff")}>
          {t.skip}
        </PillButton>
        <PillButton tone="solid" disabled={!isMobile(digits)} onClick={done}>
          {t.next}
        </PillButton>
      </div>
    </div>
  );
}

/** The end of a visit: the picks with product codes, for staff to fetch. */
export function StaffScreen() {
  const t = useStrings();
  const setView = useKioskStore((s) => s.setView);
  const name = useKioskStore((s) => s.name);
  const phone = useKioskStore((s) => s.phone);
  const [left, setLeft] = useState(STAFF_SCREEN_S);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left <= 0) resetVisit();
  }, [left]);
  return (
    // Touching the screen (staff scrolling the cards) gives them the full time again.
    <div
      className={`${SCREEN} bg-zinc-950/85`}
      role="dialog"
      aria-label={t.staffTitle}
      onPointerDown={() => setLeft(STAFF_SCREEN_S)}
    >
      <Heading title={t.staffTitle} body={t.staffBody} />
      {name || phone ? (
        <p className="-my-2 text-lg font-semibold tabular-nums">
          {[name, phone && `WhatsApp ${spaced(phone)}`].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <PickCards codes />
      <div className="flex gap-3">
        <PillButton tone="quiet" onClick={() => setView("mirror")}>
          {t.keepLooking}
        </PillButton>
        <PillButton tone="solid" onClick={resetVisit}>
          {t.newCustomer}
        </PillButton>
      </div>
      <p className="text-sm tabular-nums text-white/70">{t.resetsIn(Math.max(0, left))}</p>
    </div>
  );
}
