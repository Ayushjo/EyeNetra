import { resetVoiceSession } from "@/hooks/useVoiceAgent";
import { useKioskStore } from "@/store/kioskStore";
import { useTryOnStore } from "@/store/tryOnStore";
import { DEFAULT_INPUT_MODE, useUiStore } from "@/store/uiStore";
import { useVoiceStore } from "@/store/voiceStore";

/**
 * The one reset between customers: name, number, frame, hearts, language,
 * chat and screen; the camera goes off with it (TryOnStage). Whatever ends a visit (staff screen, "start over", nobody there)
 * calls this and nothing else.
 */
export function resetVisit() {
  useVoiceStore.getState().disconnect();
  resetVoiceSession();
  useTryOnStore.setState({ selectedFrameId: null, selectedVariantId: null, capture: null });
  useUiStore.setState({ favourites: [], inputMode: DEFAULT_INPUT_MODE });
  useKioskStore.setState({ step: "start", lang: "hi", view: "mirror", name: "", phone: "", phoneAsked: false });
}
