import { TryOnStage } from "@/components/TryOnStage";
import { VoiceSession } from "@/components/VoiceAgentPanel";
import { StaffPanel, UiBootstrap } from "@/components/StaffPanel";
import { E2EHarness } from "@/components/dev/E2EHarness";
import { loadProducts } from "@/data/products.server";

/** Prices and stock are read when the kiosk page opens, not at build time. */
export const dynamic = "force-dynamic";

/**
 * The kiosk: one screen, never scrolls. Welcome → choose on the dial (or ask
 * the assistant) → my picks → show this screen to staff → welcome. Staff
 * tools open over it in staff mode.
 */
export default async function Home() {
  return (
    <main>
      <UiBootstrap products={await loadProducts()} />
      <E2EHarness />
      <VoiceSession />
      <TryOnStage />
      <StaffPanel />
    </main>
  );
}
