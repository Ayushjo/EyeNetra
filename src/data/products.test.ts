import { describe, expect, it } from "vitest";
import { FRAMES } from "./frames";
import { dialEntries, type Product } from "./products";
import { SCANNED_FRAMES } from "./scannedFrames";

const shopFrame = FRAMES.find((f) => !SCANNED_FRAMES.some((s) => s.id === f.id))!;
const product: Product = {
  sku: "EN-TEST",
  name: "Test",
  brand: "Test",
  price: 1000,
  frameId: shopFrame.id,
  variantId: shopFrame.variants[0].id,
};

describe("dialEntries", () => {
  it("customers see the products, then the scanned frames without a price", () => {
    const list = dialEntries([product], false);
    expect(list[0]).toMatchObject({ product });
    expect(list.slice(1).map((e) => e.frame.id)).toEqual(SCANNED_FRAMES.map((f) => f.id));
    expect(list.slice(1).every((e) => e.product === null)).toBe(true);
  });

  it("staff mode adds every other frame once", () => {
    const ids = dialEntries([product], true).map((e) => e.frame.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(FRAMES.length);
  });

  it("a scanned frame that becomes a product is shown once, with its product", () => {
    const scan = SCANNED_FRAMES[0];
    const p = { ...product, sku: "EN-SCAN", frameId: scan.id, variantId: scan.variants[0].id };
    const list = dialEntries([p], false);
    expect(list.filter((e) => e.frame.id === scan.id)).toEqual([{ frame: scan, product: p }]);
  });
});
