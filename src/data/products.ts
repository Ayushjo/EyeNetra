import { FRAMES, type FrameSku } from "./frames";
import { SCANNED_FRAMES } from "./scannedFrames";

/** One product the shop sells that the mirror can show (see products.server.ts). */
export type Product = {
  sku: string;
  name: string;
  brand: string;
  price: number;
  frameId: string;
  /** The colour it is first shown in. */
  variantId: string;
};

/** A stop on the dial: a 3D frame, with its product (none for staff-only test frames). */
export type DialEntry = { frame: FrameSku; product: Product | null };

/** The frame with its first-shown colour moved to variants[0]. */
function startingIn(frame: FrameSku, variantId: string): FrameSku {
  const v = frame.variants.find((x) => x.id === variantId);
  return !v || v === frame.variants[0]
    ? frame
    : { ...frame, variants: [v, ...frame.variants.filter((x) => x !== v)] };
}

/**
 * What the dial walks: the shop's products, in the order the assistant shows
 * them (cheapest first), then the 3D-scanned frames (shown to everyone, with
 * no price until the shop lists them as products). Staff mode adds the other
 * 3D frames that have no product.
 */
export function dialEntries(products: Product[], staff: boolean): DialEntry[] {
  const out = products.flatMap<DialEntry>((p) => {
    const frame = FRAMES.find((f) => f.id === p.frameId);
    return frame ? [{ frame: startingIn(frame, p.variantId), product: p }] : [];
  });
  const listed = new Set(products.map((p) => p.frameId));
  const unlisted = (f: FrameSku) => !listed.has(f.id);
  const scans = SCANNED_FRAMES.filter(unlisted);
  out.push(...scans.map((frame) => ({ frame, product: null })));
  if (staff) {
    const scanIds = new Set(scans.map((f) => f.id));
    out.push(
      ...FRAMES.filter((f) => unlisted(f) && !scanIds.has(f.id)).map((frame) => ({ frame, product: null })),
    );
  }
  return out;
}

export const formatRupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
