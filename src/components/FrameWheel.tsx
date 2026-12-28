"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FrameSku, FrameVariant } from "@/data/frames";
import { dialEntries, formatRupees, type DialEntry } from "@/data/products";
import { FrameGlyph } from "@/components/voice/FrameGlyph";
import { FramePreviews } from "@/components/kiosk/FramePreviews";
import { usePortrait } from "@/hooks/usePortrait";
import { useStrings } from "@/lib/strings";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { useVoiceStore } from "@/store/voiceStore";
import { favKey, parseFavKey, useUiStore } from "@/store/uiStore";

/*
 * The frame dial on the right edge of the mirror (the customer stands left).
 * A big ring runs off the right edge; frames sit on its rim with the one on
 * the face at the left-most point, its neighbours above and below. The three
 * nearest are the actual 3D frames — still, in three-quarter view from a little above,
 * no boxes — drawn on a small transparent canvas. Each frame sits ON the
 * ring line, centred on it, with its name to its right (white outlined
 * text). The
 * colours of the frame on the face sit on a smaller inner ring, each named.
 * Drag up/down, scroll, or tap a frame to turn the dial; the assistant turns
 * it too.
 *
 * On an upright screen the same dial rises from the bottom edge instead: the
 * frames run left to right along its top, each with its name under it, and
 * the colours sit on the inner ring below the selected frame.
 *
 * Sizes below are for a 1408 × 792 screen; L.k scales them with the screen
 * (1rem = 16 px × k, globals.css "Kiosk").
 */

/** Heart button on the selected box (px, = Tailwind h-7 w-7). */
const HEART_SIZE = 28;
/** The dial loops only from this many frames (no repeats on screen). */
const FILL_DIAL = 6;
/** Angle between neighbouring frames on the ring (~22°: five fit on screen). */
const STEP = 0.39;
/** Gap between a frame and its name (px). */
const LABEL_GAP = 10;
// ===== Disc size & look — tune here ========================================
/**
 * Layout radius as a fraction of the mirror's height: where the frames,
 * selection box and colours go. Change DISC_DRAW to resize only the circle.
 */
const DISC_RADIUS = 0.68;
/** Size of the drawn circle only (× layout radius) — nothing else moves. */
const DISC_DRAW = 0.88;
/** How far the disc's centre sits beyond the panel's right edge (× radius). */
const CENTRE_OUT = 0.22;
/** Inner (colour) track radius (× disc radius). */
const INNER = 0.38;
/**
 * Frosted glass, baked into two transparent images (scripts/make-wheel-frost.py):
 * a faint haze over the whole disc, and a milky band fading in toward the
 * rim. These replaced two live backdrop blurs of the camera picture, which
 * the GPU had to redo for every video frame and which slowed face tracking.
 */
const FROST_CENTRE_SRC = "/images/wheel-frost-centre.png";
const FROST_RIM_SRC = "/images/wheel-frost-rim.png";
/**
 * Shadow under frames on the dark disc: "light" (white glow, crossfading to
 * black inside the selection box) or "dark" (black everywhere).
 */
const DISC_SHADOW_TONE: "light" | "dark" = "dark";
/** Dark tint: alpha at the centre and at the rim. Dense enough that the sun behind it is no blot. */
const TINT_CENTRE = 0.84;
const TINT_RIM = 0.74;
// ============================================================================
/** Selection box: inner padding, name/details width, gap to the colours (px). */
const BOX_PAD = 12;
const BOX_LABEL_W = 132;
const BOX_COLOUR_GAP = 20;
/** The selected frame + box pull left of the ring (px) and grow (× size). */
const SELECT_SHIFT = 40;
const SELECT_GROW = 0.12;
/** Angle between neighbouring colours on the inner ring. */
const COLOUR_STEP = 0.5;
/** Upright dial (px, from the panel's bottom edge): the frames' ring and the colours' ring at their top. */
const UP_RING_Y = 362;
const UP_COLOUR_Y = 222;
/** Upright: rim above the frames' ring, card size, its step up, the gap between colours. */
const UP_RIM = 75;
const UP_BOX = { w: 180, h: 146 };
const UP_SHIFT = 24;
const UP_COLOUR_GAP = 84;
const mod = (i: number, n: number) => ((i % n) + n) % n;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Line-drawing shape for a catalogue frame (FrameGlyph), from its id/name. */
function shapeOf(f: FrameSku): string {
  const s = `${f.id} ${f.name}`.toLowerCase();
  if (/aviator|pilot/.test(s)) return "aviator";
  if (/cat/.test(s)) return "cat-eye";
  if (/round|panto/.test(s)) return "round";
  if (/oval/.test(s)) return "oval";
  if (/square|wayfarer|sport|hexagon|shield|oversize/.test(s)) return "square";
  return "rectangular";
}

type Layout = {
  W: number;
  H: number;
  /** Screen scale: 1 on a 1408 × 792 screen. */
  k: number;
  /** Upright screen: the disc rises from the bottom edge. */
  up: boolean;
  /** Radius of the drawn disc. */
  disc: number;
  /** Radius the frames sit on (inside the disc, near its edge). */
  Ri: number;
  /** Colour track radius. */
  r: number;
  cx: number;
  cy: number;
  frameW: number;
  /** Angle between neighbouring frames, and how far a finger moves for one (px). */
  step: number;
  stepPx: number;
  /** Angle between neighbouring colours, and how far along the ring they slide in. */
  colourStep: number;
  colourSlide: number;
  /** Name/details width: fits between a frame and the colours. */
  labelW: number;
  /** Size of the selection box, and where its frame's centre is in it. */
  box: { w: number; h: number; x: number; y: number };
};

/** The upright dial: a wide disc whose top shows above the bottom edge. */
function computeUprightLayout(panelW: number, panelH: number, k: number): Layout {
  const W = panelW / k;
  const H = panelH / k;
  const frameW = 104;
  // Five frames across, on a gentle curve.
  const gap = W / 4.9;
  const Ri = Math.max(600, W * 0.8);
  const cy = H - UP_RING_Y + Ri;
  const r = cy - (H - UP_COLOUR_Y);
  return {
    W: panelW,
    H: panelH,
    k,
    up: true,
    disc: (Ri + UP_RIM) * k,
    Ri: Ri * k,
    r: r * k,
    cx: panelW / 2,
    cy: cy * k,
    frameW: frameW * k,
    step: Math.asin(gap / Ri),
    stepPx: gap * k,
    colourStep: UP_COLOUR_GAP / r,
    colourSlide: 122 / r,
    labelW: (UP_BOX.w - BOX_PAD * 2) * k,
    box: { w: UP_BOX.w * k, h: UP_BOX.h * k, x: (UP_BOX.w / 2) * k, y: (BOX_PAD + frameW * 0.31) * k },
  };
}

function computeLayout(panelW: number, panelH: number, k: number): Layout {
  const W = panelW / k;
  const H = panelH / k;
  /** Width of the selected frame (the others are smaller). */
  const frameW = Math.min(104, W * 0.26);
  // A big disc: runs off the top and bottom, its left-most edge inside the panel.
  const R = Math.max(160, Math.min(H * DISC_RADIUS, (W - 8) / (1 - CENTRE_OUT)));
  const cx = W + R * CENTRE_OUT;
  const cy = H / 2;
  const r = R * INNER;
  // The selection box may stick out past the disc's left edge, but its right
  // edge always stays clear of the middle colour (18 px radius) and it never
  // leaves the panel: on a narrow mirror its text column narrows instead.
  const boxRight = cx - r - 18 - BOX_COLOUR_GAP;
  const fixedW = BOX_PAD + frameW + LABEL_GAP + BOX_PAD;
  const labelW = Math.max(72, Math.min(BOX_LABEL_W, boxRight - 4 - fixedW));
  const boxW = fixedW + labelW;
  const boxH = Math.max(84, frameW * 0.62 + BOX_PAD * 2);
  const boxX = boxRight - boxW;
  // Frames turn on the circle through the selected frame's spot in the box.
  const Ri = cx - (boxX + BOX_PAD + frameW / 2);
  return {
    W: panelW,
    H: panelH,
    k,
    up: false,
    disc: R * DISC_DRAW * k,
    Ri: Ri * k,
    r: r * k,
    cx: cx * k,
    cy: cy * k,
    frameW: frameW * k,
    step: STEP,
    stepPx: R * k * Math.sin(STEP),
    colourStep: COLOUR_STEP,
    colourSlide: COLOUR_SLIDE_RAD,
    labelW: labelW * k,
    box: { w: boxW * k, h: boxH * k, x: (BOX_PAD + frameW / 2) * k, y: (boxH / 2) * k },
  };
}

/** Point on a ring; theta 0 = left-most point, positive = downward (upright: top-most, rightward). */
function onRing(L: Layout, radius: number, theta: number) {
  if (L.up) return { x: L.cx + radius * Math.sin(theta), y: L.cy - radius * Math.cos(theta) };
  return { x: L.cx - radius * Math.cos(theta), y: L.cy + radius * Math.sin(theta) };
}

type Slot = {
  /** Unwrapped position on the dial (stable React key while it turns). */
  idx: number;
  entry: DialEntry;
  /** Point on the outer ring (panel px): the frame is centred here, its name to the right. */
  x: number;
  y: number;
  /** Frame width (px). */
  w: number;
  /** 0..1 — the 3D frame, for the three nearest. */
  model: number;
  /** 0..1 — line drawing, for the outer ones. */
  glyph: number;
  opacity: number;
  /** 0..1: how much this frame is the selected one (its box fades with it). */
  sel: number;
};

/**
 * The frames on the dial around `pos`. `picked` 0..1: a frame has been chosen,
 * so the middle one is the selected one; at 0 all of them just sit on the ring.
 */
function slotsAt(L: Layout, pos: number, picked: number, list: DialEntry[], wrap: boolean): Slot[] {
  const out: Slot[] = [];
  const base = Math.round(pos);
  for (let j = -3; j <= 3; j++) {
    const idx = base + j;
    if (!wrap && (idx < 0 || idx >= list.length)) continue;
    const d = idx - pos;
    const ad = Math.abs(d);
    if (ad > 2.6) continue;
    const { x, y } = onRing(L, L.Ri, d * L.step);
    const sel = picked * clamp01(1 - ad / 0.55);
    out.push({
      idx,
      entry: list[mod(idx, list.length)],
      // The selected frame steps out: a little off the ring, a little bigger.
      x: x - (L.up ? 0 : SELECT_SHIFT) * L.k * sel,
      y: y - (L.up ? UP_SHIFT : 0) * L.k * sel,
      w: L.frameW * (1 - 0.16 * Math.min(ad, 2)) * (1 + SELECT_GROW * sel),
      // All five on screen are 3D; only frames turning in/out past them
      // fall back to the line drawing.
      model: clamp01((2.6 - ad) / 0.3),
      glyph: clamp01((ad - 2.3) / 0.3),
      // Upright the outermost are gone before the screen's edge.
      opacity: (1 - 0.35 * Math.max(0, ad - 1)) * (L.up ? clamp01((2.6 - ad) / 0.5) : 1),
      sel,
    });
  }
  return out;
}

/**
 * Colour slide-in: a pause first (the dial mostly settles on the new frame,
 * then its colours follow), then per-colour duration, stagger, and how far
 * along the ring each comes from.
 */
const COLOUR_DELAY_MS = 250;
const COLOUR_SLIDE_MS = 380;
/** The previous frame's colours leave within the pause (per colour, staggered). */
const COLOUR_EXIT_MS = 240;
const COLOUR_STAGGER_MS = 70;
const COLOUR_SLIDE_RAD = 0.6;

/**
 * Colours of the frame on the face, on the inner ring, each named. When the
 * frame changes, the new colours wait a moment, then slide in along the ring
 * from the side the dial turned from (next frame → from below), staggered,
 * fading in; meanwhile the previous frame's colours slide on out the other
 * side (next frame → up and away), fading out. Own
 * component + own animation state: the dial and its 3D canvas don't
 * re-render while the colours move.
 */
function ColourRing({
  L,
  frameId,
  frameIdx,
  count,
  variants,
  currentId,
  onPick,
}: {
  L: Layout;
  frameId: string;
  frameIdx: number;
  /** Stops on the dial (to know which way round it turned). */
  count: number;
  variants: FrameVariant[];
  currentId: string;
  onPick: (variantId: string) => void;
}) {
  type Shown = { frameId: string; variants: FrameVariant[]; currentId: string };
  /** A set sliding in: the side it comes from, start time, how many colours. */
  type Enter = { dir: number; t0: number; n: number };
  /**
   * A set sliding out, from wherever each colour was when it started leaving
   * (it may still have been on its way in): start opacity + ring offset.
   */
  type Leaving = Shown & { dir: number; t0: number; op0: number[]; off0: number[] };

  const prevIdx = useRef(frameIdx);
  /** What was on the ring before this render (the set that leaves on a frame change). */
  const shownRef = useRef<Shown>({ frameId, variants, currentId });
  const enterRef = useRef<Enter | null>(null);
  const leavingRef = useRef<Leaving[]>([]);
  /** Animation clock (performance.now), ticking only while something moves. */
  const [now, setNow] = useState(0);
  const rafRef = useRef(0);

  const enterEnd = (e: Enter) => e.t0 + COLOUR_DELAY_MS + COLOUR_SLIDE_MS + COLOUR_STAGGER_MS * Math.max(0, e.n - 1);
  const leaveEnd = (l: Leaving) => l.t0 + COLOUR_EXIT_MS + COLOUR_STAGGER_MS * Math.max(0, l.variants.length - 1);
  /** Entering colour i at time t: 0..1 progress (eased). */
  const enterEased = (e: Enter, i: number, t: number) => {
    const local = clamp01((t - e.t0 - COLOUR_DELAY_MS - i * COLOUR_STAGGER_MS) / COLOUR_SLIDE_MS);
    return 1 - Math.pow(1 - local, 3);
  };

  // Declared before the effect that records what is shown, so it still sees
  // the previous frame's colours here.
  useEffect(() => {
    const from = prevIdx.current;
    prevIdx.current = frameIdx;
    if (from === frameIdx) return;
    const t0 = performance.now();
    // Shortest way round the dial decides the side the colours come from.
    let d = mod(frameIdx - from, Math.max(1, count));
    if (d > count / 2) d -= count;
    const dir = d >= 0 ? 1 : -1;

    // The set on the ring leaves from where it is right now — fully in place,
    // or part-way in after a quick second turn.
    const old = shownRef.current;
    const enter = enterRef.current;
    const op0 = old.variants.map((_, i) => (enter ? enterEased(enter, i, t0) : 1));
    const off0 = old.variants.map((_, i) => (enter ? enter.dir * L.colourSlide * (1 - op0[i]) : 0));
    leavingRef.current = [
      ...leavingRef.current.filter((l) => leaveEnd(l) > t0),
      ...(old.variants.length > 1 && op0.some((o) => o > 0.02) ? [{ ...old, dir, t0, op0, off0 }] : []),
    ];
    enterRef.current = { dir, t0, n: variants.length };
    setNow(t0);

    if (!rafRef.current) {
      const tick = (t: number) => {
        setNow(t);
        const e = enterRef.current;
        const busy = (e && t < enterEnd(e)) || leavingRef.current.some((l) => t < leaveEnd(l));
        if (!busy) {
          enterRef.current = null;
          leavingRef.current = [];
          rafRef.current = 0;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    }
    // Only a frame change starts the slide (variants follow the frame).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameId]);
  useEffect(() => {
    shownRef.current = { frameId, variants, currentId };
  }, [frameId, variants, currentId]);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const baseTheta = (i: number, n: number) => (i - (n - 1) / 2) * L.colourStep;

  const swatch = (
    v: FrameVariant,
    key: string,
    theta: number,
    opacity: number,
    active: boolean,
    interactive: boolean,
  ) => {
    const { x, y } = onRing(L, L.r, theta);
    return (
      <button
        key={key}
        type="button"
        onClick={interactive ? () => onPick(v.id) : undefined}
        tabIndex={interactive ? undefined : -1}
        aria-hidden={interactive ? undefined : true}
        aria-pressed={interactive ? active : undefined}
        className={`absolute flex -translate-x-1/2 flex-col items-center gap-1 ${interactive ? "pointer-events-auto" : "pointer-events-none"}`}
        style={{ left: x, top: y - 18 * L.k, opacity }}
      >
        <span
          // The selected colour's white ring is drawn separately (it glides
          // between colours); leaving sets keep a static one.
          className={`block h-9 w-9 rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.35)] transition active:scale-90 ${
            !interactive && active ? "ring-[0.1875rem] ring-white" : "ring-[0.125rem] ring-white/40 hover:ring-white/70"
          }`}
          style={{ backgroundColor: v.frameColor }}
        />
        <span
          className={`whitespace-nowrap text-[0.6875rem] leading-none ${
            active ? "font-semibold text-white" : "font-medium text-white/70"
          }`}
        >
          {v.name}
        </span>
      </button>
    );
  };

  const enter = enterRef.current;
  return (
    <>
      {/* Previous frames' colours slide on, out the far side, fading. */}
      {leavingRef.current.map((l) =>
        l.variants.map((v, i) => {
          const local = clamp01((now - l.t0 - i * COLOUR_STAGGER_MS) / COLOUR_EXIT_MS);
          if (local >= 1 || l.op0[i] <= 0.02) return null;
          const eased = local * local; // ease-in: leaves gently, then goes
          return swatch(
            v,
            `${l.frameId}-${l.t0}-${v.id}-out`,
            baseTheta(i, l.variants.length) + l.off0[i] - l.dir * L.colourSlide * eased,
            l.op0[i] * (1 - eased),
            v.id === l.currentId,
            false,
          );
        }),
      )}
      {/* The new frame's colours: a pause, then in from the side the dial turned from. */}
      {variants.length > 1
        ? variants.map((v, i) => {
            let theta = baseTheta(i, variants.length);
            let opacity = 1;
            if (enter) {
              const eased = enterEased(enter, i, now);
              theta += enter.dir * L.colourSlide * (1 - eased);
              opacity = eased;
            }
            return swatch(v, `${frameId}-${v.id}`, theta, opacity, v.id === currentId, true);
          })
        : null}
      {/* The selected colour's white ring: glides to a newly picked colour;
          on a frame change it rides in with its colour. */}
      {(() => {
        const ai = variants.findIndex((v) => v.id === currentId);
        if (variants.length < 2 || ai < 0) return null;
        let theta = baseTheta(ai, variants.length);
        let opacity = 1;
        if (enter) {
          const eased = enterEased(enter, ai, now);
          theta += enter.dir * L.colourSlide * (1 - eased);
          opacity = eased;
        }
        const { x, y } = onRing(L, L.r, theta);
        const glide = "320ms cubic-bezier(0.2, 0.8, 0.2, 1)";
        return (
          <span
            key={`ring-${frameId}`}
            className="pointer-events-none absolute h-11 w-11 rounded-full border-[0.1875rem] border-white shadow-[0_0_14px_rgba(255,255,255,0.35)]"
            style={{
              left: x - 22 * L.k,
              top: y - 22 * L.k,
              opacity,
              transition: enter ? "none" : `left ${glide}, top ${glide}`,
            }}
            aria-hidden
          />
        );
      })()}
    </>
  );
}

const HEART =
  "M12 21s-7.5-4.9-9.8-9.2C.6 8.6 2.4 5.4 5.6 5.4c1.9 0 3.4 1 4.3 2.5L12 10.6l2.1-2.7c.9-1.5 2.4-2.5 4.3-2.5 3.2 0 5 3.2 3.4 6.4C19.5 16.1 12 21 12 21Z";

export function FrameWheel() {
  const t = useStrings();
  const portrait = usePortrait();
  const boxRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 0, H: 0, k: 1 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({
        W: el.clientWidth,
        H: el.clientHeight,
        k: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16,
      }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const selectedFrameId = useTryOnStore((s) => s.selectedFrameId);
  const selectedVariantId = useTryOnStore((s) => s.selectedVariantId);
  const setFrame = useTryOnStore((s) => s.setFrame);
  const setVariant = useTryOnStore((s) => s.setVariant);
  const frame = useTryOnStore((s) => s.selectedFrame());
  const products = useKioskStore((s) => s.products);
  const staffMode = useUiStore((s) => s.staffMode);

  const favourites = useUiStore((s) => s.favourites);
  const toggleFavourite = useUiStore((s) => s.toggleFavourite);
  // Frames with at least one hearted colour (the small heart by a name).
  const favFrames = useMemo(() => new Set(favourites.map((k) => parseFavKey(k).frameId)), [favourites]);

  const list = useMemo(() => dialEntries(products, staffMode), [products, staffMode]);
  const n = list.length;
  const wrap = n >= FILL_DIAL;
  const listIdx = list.findIndex((e) => e.frame.id === selectedFrameId);
  const selIdx = Math.max(0, listIdx);
  /** Nothing is selected until the customer taps a frame or the assistant shows one. */
  const chosen = listIdx >= 0;
  /** The colour a frame is shown in: the chosen one on the face, else its first. */
  const variantOf = (f: FrameSku): FrameVariant =>
    (f.id === selectedFrameId && f.variants.find((v) => v.id === selectedVariantId)) || f.variants[0];

  // Frames the assistant showed this visit (their place in its list).
  const suggestions = useVoiceStore((s) => s.suggestions);

  // Dial position (unwrapped frame index, fractional while turning).
  const posRef = useRef(selIdx);
  const targetRef = useRef(selIdx);
  const [pos, setPos] = useState(selIdx);
  // 0..1: the selection box, growing in with the first chosen frame.
  const pickedRef = useRef(chosen ? 1 : 0);
  const pickedGoalRef = useRef(pickedRef.current);
  const [picked, setPicked] = useState(pickedRef.current);
  const rafRef = useRef(0);
  const invalidateRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef(false);

  const animate = useCallback(() => {
    if (rafRef.current) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      const p = posRef.current;
      const goal = targetRef.current;
      const ease = (from: number, to: number) =>
        Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-dt / 90));
      // A finger on the dial decides the position itself.
      const next = draggingRef.current ? p : ease(p, goal);
      posRef.current = next;
      setPos(next);
      pickedRef.current = ease(pickedRef.current, pickedGoalRef.current);
      setPicked(pickedRef.current);
      invalidateRef.current?.();
      const moving = (next !== goal && !draggingRef.current) || pickedRef.current !== pickedGoalRef.current;
      rafRef.current = moving ? requestAnimationFrame(step) : 0;
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  /** Put a dial entry on the face, in the colour the dial shows it in. */
  const putOn = useCallback(
    (f: FrameSku) => {
      if (f.id === useTryOnStore.getState().selectedFrameId) return;
      setFrame(f.id);
      setVariant(f.variants[0].id);
    },
    [setFrame, setVariant],
  );

  useEffect(() => {
    pickedGoalRef.current = chosen ? 1 : 0;
    if (pickedRef.current !== pickedGoalRef.current) animate();
  }, [chosen, animate]);

  /** Turn to an (unwrapped) dial position and, with `wear`, put that frame on the face. */
  const commit = useCallback(
    (target: number, wear: boolean) => {
      if (n === 0) return;
      const to = wrap ? target : Math.min(n - 1, Math.max(0, target));
      targetRef.current = to;
      animate();
      if (wear) putOn(list[mod(to, n)].frame);
    },
    [animate, putOn, list, n, wrap],
  );

  // Staff mode adds frames, which renumbers the dial: jump straight to the frame on the face, no spin.
  const listRef = useRef(list);
  useEffect(() => {
    if (listRef.current === list) return;
    listRef.current = list;
    posRef.current = targetRef.current = selIdx;
    setPos(selIdx);
    invalidateRef.current?.();
  }, [list, selIdx]);

  // Follow the frame on the face (the assistant, or a commit above): turn
  // the short way round to it.
  useEffect(() => {
    if (listIdx < 0 || n === 0) return;
    const cur = targetRef.current;
    if (mod(Math.round(cur), n) === selIdx && (wrap || Math.round(cur) === selIdx)) return;
    const k = wrap ? Math.round((cur - selIdx) / n) : 0;
    targetRef.current = selIdx + k * n;
    animate();
  }, [selIdx, listIdx, n, wrap, animate]);

  const L = useMemo(
    () => (portrait ? computeUprightLayout : computeLayout)(size.W, size.H, size.k),
    [size, portrait],
  );
  const slots = useMemo(
    () => (size.W > 0 && n > 0 ? slotsAt(L, pos, picked, list, wrap) : []),
    [L, pos, picked, size.W, list, n, wrap],
  );

  // Drag to turn: along the edge the dial sits on, one frame per frame spacing. Before a
  // first frame is chosen it only looks through them; after that, turning
  // puts the frame in the box on the face.
  const drag = useRef<{ at: number; pos: number; id: number; active: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { at: L.up ? e.clientX : e.clientY, pos: posRef.current, id: e.pointerId, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const moved = (L.up ? e.clientX : e.clientY) - d.at;
    if (!d.active && Math.abs(moved) > 8 * L.k) {
      d.active = true;
      draggingRef.current = true;
      discRef.current?.setPointerCapture(d.id);
    }
    if (d.active) {
      posRef.current = d.pos - moved / L.stepPx;
      setPos(posRef.current);
      invalidateRef.current?.();
    }
  };
  const onPointerEnd = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    draggingRef.current = false;
    commit(Math.round(posRef.current), chosen);
  };

  // Mouse wheel / trackpad: one frame per notch (non-passive, so the page doesn't scroll).
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let acc = 0;
    let lastStep = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      acc += e.deltaY;
      const now = performance.now();
      if (Math.abs(acc) < 40 || now - lastStep < 140) return;
      lastStep = now;
      const dir = Math.sign(acc);
      acc = 0;
      commit(Math.round(targetRef.current) + dir, chosen);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [commit, chosen]);

  const variants = frame.variants;
  const current = variants.find((v) => v.id === selectedVariantId) ?? variants[0];

  return (
    <>
    <div
      ref={boxRef}
      // Above the assistant overlay (z-40) so its bottom vignette doesn't dim
      // the dial; click-through except for the disc and its buttons. (Where
      // the disc overlaps the pills / message box — narrow screens only —
      // the disc now wins.)
      // overflow-clip, not -hidden: a hidden overflow can still be scrolled
      // (focus / scrollIntoView on a button near the edge slid the whole
      // dial sideways); clip can't scroll at all.
      // Upright the assistant and its controls stand on the disc, so there
      // the dial is under the overlay.
      className={`pointer-events-none absolute bottom-0 right-0 touch-none select-none overflow-clip ${
        portrait ? "left-0 z-[35] h-[29rem]" : "top-0 z-[45] w-[clamp(21rem,38%,30rem)]"
      }`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      role="group"
      aria-label={t.chooseFrame}
    >
      {size.W > 0 ? (
        <>
          {/* Dark frosted-glass disc: one consistent surface for the frames,
              whatever is behind the customer. Frosted-glass images (light
              haze in the middle, milky toward the rim) under a radial tint;
              a fine edge, a faint inner track for the colours. The disc is the drag surface — the
              panel around it lets clicks through to the controls below.
              Gradients use "closest-side" so 100 % is the rim (plain
              "circle" measures to the corner, 1.41 × the radius). */}
          <div
            ref={discRef}
            className="pointer-events-auto absolute rounded-full"
            style={{
              left: L.cx - L.disc,
              top: L.cy - L.disc,
              width: L.disc * 2,
              height: L.disc * 2,
              boxShadow: "0 12px 48px rgba(0,0,0,0.35)",
            }}
          >
            {[FROST_CENTRE_SRC, FROST_RIM_SRC].map((src) => (
              <div
                key={src}
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ backgroundImage: `url(${src})`, backgroundSize: "100% 100%" }}
                aria-hidden
              />
            ))}
            <div
              className="pointer-events-none absolute inset-0 rounded-full border border-white/15"
              style={{
                background: `radial-gradient(circle closest-side, rgba(20,20,36,${TINT_CENTRE}) 0%, rgba(20,20,36,${(TINT_CENTRE + TINT_RIM) / 2}) 55%, rgba(20,20,36,${TINT_RIM}) 100%)`,
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)",
              }}
            />
          </div>

          {/* The colour track: a faint circle the colours sit on. */}
          <div
            className="pointer-events-none absolute rounded-full border border-white/15"
            style={{ left: L.cx - L.r, top: L.cy - L.r, width: L.r * 2, height: L.r * 2 }}
            aria-hidden
          />

          {/* The selected frame's box rides with that frame: it comes in with
              the incoming frame and leaves (fading) with the outgoing one. */}
          {slots
            .filter((s) => s.sel > 0)
            .map((s) => (
              <div
                key={`box-${s.idx}`}
                className="pointer-events-none absolute rounded-2xl bg-white/90 shadow-[0_8px_28px_rgba(0,0,0,0.35)] ring-1 ring-white"
                style={{
                  // Same proportions as the frame inside it, grown with it.
                  left: s.x - L.box.x * (1 + SELECT_GROW * s.sel),
                  top: s.y - L.box.y * (1 + SELECT_GROW * s.sel),
                  width: L.box.w * (1 + SELECT_GROW * s.sel),
                  height: L.box.h * (1 + SELECT_GROW * s.sel),
                  opacity: s.sel * s.opacity,
                }}
                aria-hidden
              />
            ))}

          {/* Under each frame: a soft spectacle shadow on the ground — white
              on the dark disc, black in the light box (same shape and spot),
              crossfading as a frame moves in or out of the box. Images from
              scripts/make-frame-shadow.py. Nothing behind the frames. */}
          {slots.map((s) =>
            (DISC_SHADOW_TONE === "dark"
              ? ([["dark", s.opacity]] as const)
              : ([
                  ["light", (1 - s.sel) * s.opacity],
                  ["dark", s.sel * s.opacity],
                ] as const)
            ).map(([tone, opacity]) =>
              opacity > 0 ? (
                // eslint-disable-next-line @next/next/no-img-element -- tiny static decoration, no optimisation needed
                <img
                  key={`shadow-${s.idx}-${tone}`}
                  src={`/images/frame-shadow-${tone}.png`}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute max-w-none select-none"
                  style={{
                // 800×380 image in the dial's three-quarter view (front band
                // lower left, arms to the upper right), with a 40 px margin for
                // the blur; the shape keeps its size and spot under the frame.
                left: s.x - (s.w * 400) / 720,
                top: s.y - s.w * 0.08 - (s.w * 40) / 720,
                width: (s.w * 800) / 720,
                height: (s.w * 380) / 720,
                opacity,
              }}
                  aria-hidden
                />
              ) : null,
            ),
          )}

          <FramePreviews
            W={L.W}
            H={L.H}
            items={slots
              .filter((s) => s.model > 0)
              .map((s) => ({
                key: s.idx,
                frame: s.entry.frame,
                variant: variantOf(s.entry.frame),
                x: s.x,
                y: s.y,
                width: s.w * s.model,
              }))}
            invalidateRef={invalidateRef}
          />

          {/* Touch targets: frame + its name to the right; the selected one
              (inside the box) also shows its details under the name. */}
          {slots.map((s) => {
            const { frame, product } = s.entry;
            const h = Math.max(s.w * 0.5, 40 * L.k);
            const boxed = s.sel > 0.5;
            // Upright, a name on the ring keeps to its own share of it.
            const labelW = L.up && !boxed ? L.stepPx * 0.8 : L.labelW;
            const shown = suggestions.findLast((x) => x.frameId === frame.id);
            const details = !boxed
              ? []
              : [
                  product ? `${product.brand} · ${formatRupees(product.price)}` : null,
                  shown?.total
                    ? `${t.shapes[shown.shape ?? ""] ?? shown.shape ?? ""} · ${(shown.index ?? 0) + 1} / ${shown.total}`
                    : `${Math.round(frame.fit.frameWidthMm)} mm · ${t.colours(frame.variants.length)}`,
                ].filter((x) => x !== null);
            return (
              <button
                key={s.idx}
                type="button"
                onClick={() => commit(s.idx, true)}
                aria-pressed={boxed}
                aria-label={product?.name ?? frame.name}
                className={`pointer-events-auto absolute flex items-center ${L.up ? "flex-col text-center" : "text-left"}`}
                style={L.up ? {
                  left: s.x - labelW / 2,
                  top: s.y - h / 2 - 4 * L.k,
                  width: labelW,
                  opacity: s.opacity,
                  rowGap: 4 * L.k,
                } : {
                  left: s.x - s.w / 2 - 4 * L.k,
                  top: s.y - h / 2 - 4 * L.k,
                  height: h + 8 * L.k,
                  opacity: s.opacity,
                  columnGap: (LABEL_GAP - 4) * L.k,
                }}
              >
                <span className="relative block shrink-0" style={{ width: s.w + 8 * L.k, height: L.up ? h + 4 * L.k : s.w * 0.5 }}>
                  {s.glyph > 0 ? (
                    <FrameGlyph
                      shape={shapeOf(frame)}
                      color="rgba(255,255,255,0.85)"
                      className="absolute inset-x-1 top-1/2 h-[70%] -translate-y-1/2"
                    />
                  ) : null}
                </span>
                <span
                  className={`flex flex-col gap-0.5 ${L.up ? "items-center" : ""}`}
                  // The lowest name wraps early: the My picks heart is beside it.
                  style={{ width: !L.up && s.y > L.H * 0.8 ? 88 * L.k : labelW }}
                >
                  <span
                    className={`flex items-center gap-1.5 leading-tight ${
                      boxed ? "text-[0.9375rem] font-semibold text-zinc-900" : "text-xs font-medium text-white/85"
                    }`}
                  >
                    {/* Nothing before the name: it lines up with the details
                        under it. A favourite's heart follows the name (the
                        boxed frame has its own heart button instead). */}
                    <span className="line-clamp-2">{product?.name ?? frame.name}</span>
                    {!boxed && favFrames.has(frame.id) ? (
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-rose-500" fill="currentColor" aria-label={t.liked}>
                        <path d={HEART} />
                      </svg>
                    ) : null}
                  </span>
                  {details.map((line, i) => (
                    <span key={i} className="max-w-full truncate text-xs leading-snug text-zinc-500">
                      {line}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}

          {/* Colours only once a frame is on the face. */}
          {selectedFrameId ? (
            <ColourRing
              L={L}
              frameId={frame.id}
              frameIdx={selIdx}
              count={n}
              variants={variants}
              currentId={current.id}
              onPick={setVariant}
            />
          ) : null}

          {/* Heart in the selected box's top-right corner: outline, filled
              once the frame is a favourite. Rides with the box, and stacks
              above everything else in the dial (3D previews, labels). */}
          {slots
            .filter((s) => s.sel > 0.5)
            .map((s) => {
              const grow = 1 + SELECT_GROW * s.sel;
              const f = s.entry.frame;
              const key = favKey(f.id, variantOf(f).id);
              const fav = favourites.includes(key);
              return (
                <button
                  key={`heart-${s.idx}`}
                  type="button"
                  onClick={() => toggleFavourite(key)}
                  aria-pressed={fav}
                  aria-label={t.like}
                  className="pointer-events-auto absolute z-20 grid h-7 w-7 place-items-center rounded-full before:absolute before:-inset-2.5 transition-transform active:scale-90"
                  style={{
                    // Box: left = x − box.x·grow, width = box.w·grow.
                    left: s.x - L.box.x * grow + L.box.w * grow - (HEART_SIZE + 4) * L.k,
                    top: s.y - L.box.y * grow + 4 * L.k,
                    opacity: s.sel * s.opacity,
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`h-[1.125rem] w-[1.125rem] ${fav ? "text-rose-500" : "text-zinc-500"}`}
                    fill={fav ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth={fav ? 0 : 1.8}
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d={HEART} />
                  </svg>
                </button>
              );
            })}
        </>
      ) : null}
    </div>
      {/* My picks: bottom-right corner of the mirror. A white outline heart
          with a red count badge. Outside the dial's layer and above the assistant overlay
          (z-40), whose bottom vignette otherwise greys it. */}
      <button
        type="button"
        onClick={() => useKioskStore.getState().setView("picks")}
        aria-label={`${t.myPicks} (${favourites.length})`}
        className="pointer-events-auto absolute bottom-3 right-3 z-50 grid h-14 w-14 place-items-center rounded-full text-white transition active:scale-95 sm:bottom-4 sm:right-4 portrait:right-[2rem]"
      >
        <svg
          viewBox="0 0 24 24"
          // Bold line, light shadow: a thin outline's anti-aliased edges plus
          // a dark halo read as grey next to the white selection box.
          className="h-8 w-8 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.35)]"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.6}
          strokeLinejoin="round"
          aria-hidden
        >
          <path d={HEART} />
        </svg>
        {favourites.length > 0 ? (
          <span className="absolute right-0.5 top-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-red-500 px-1 text-[0.6875rem] font-semibold leading-none text-white tabular-nums shadow">
            {favourites.length}
          </span>
        ) : null}
      </button>
    </>
  );
}
