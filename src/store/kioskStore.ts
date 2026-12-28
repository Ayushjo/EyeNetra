import { create } from "zustand";
import type { Product } from "@/data/products";

export type Lang = "hi" | "en";
/** Touch to start → the assistant's questions (camera off) → the mirror. */
export type KioskStep = "start" | "ask" | "mirror";
/** What covers the mirror: nothing, the customer's picks, their number, or the screen for staff. */
export type KioskView = "mirror" | "picks" | "phone" | "staff";

type KioskState = {
  products: Product[];
  lang: Lang;
  step: KioskStep;
  view: KioskView;
  /** What the customer told us. Kept in memory only, gone with resetVisit(). */
  name: string;
  phone: string;
  phoneAsked: boolean;
  /** Going to "staff" passes by "phone" the first time in a visit. */
  setView: (view: KioskView) => void;
};

export const useKioskStore = create<KioskState>((set) => ({
  products: [],
  lang: "hi",
  step: "start",
  view: "mirror",
  name: "",
  phone: "",
  phoneAsked: false,
  setView: (view) =>
    set((s) => (view === "staff" && !s.phoneAsked ? { view: "phone", phoneAsked: true } : { view })),
}));

export const productOf = (frameId: string | null): Product | null =>
  useKioskStore.getState().products.find((p) => p.frameId === frameId) ?? null;
