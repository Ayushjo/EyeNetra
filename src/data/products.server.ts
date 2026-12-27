import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Product } from "./products";

/** Simple CSV (no quoted commas — the same files voice_agent/catalogue.py reads). */
function rows(text: string): Record<string, string>[] {
  const [head, ...lines] = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const keys = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [keys[i], v.trim()])));
}

/**
 * The assistant's own catalogue, so the dial and the assistant always agree on
 * names, prices, codes and order: in stock, with a 3D model, cheapest first.
 */
export async function loadProducts(): Promise<Product[]> {
  const dir = path.join(process.cwd(), "voice_agent", "data");
  const [frames, map] = await Promise.all([
    readFile(path.join(dir, "frames.csv"), "utf8"),
    readFile(path.join(dir, "tryon_map.csv"), "utf8"),
  ]);
  const tryon = new Map(rows(map).map((r) => [r.sku, r]));
  return rows(frames)
    .filter((r) => Number(r.stock) > 0 && tryon.has(r.sku))
    .map((r) => ({
      sku: r.sku,
      name: r.name,
      brand: r.brand,
      price: Number(r.price),
      frameId: tryon.get(r.sku)!.tryon_frame_id,
      variantId: tryon.get(r.sku)!.tryon_variant_id,
    }))
    .sort((a, b) => a.price - b.price);
}
