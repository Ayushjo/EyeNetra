"""
fast_intent.py — answer the obvious turns without waiting for the LLM.

Measured end to end (e2e_customer.py, 17 Nov): Gemini 2.5 Flash takes
1.0–1.4 s per turn even when all it does is pick "next_frame" for
"अगला दिखाओ". Most turns in the try-on loop are exactly that: next / like /
show-the-staff, or one of the mirror's quick answers. Here they are matched deterministically, gated by the
functions the current flow node actually offers, and anything that is not
an unambiguous match (questions, negations, mixed intents) still goes to the
LLM. Precision over recall: a miss costs one second, a wrong action costs
the customer.
"""

import re
import unicodedata

_NEG = re.compile(r"नहीं|नही|ना\b|मत\b|\bnahi|\bnahin|\bno\b|\bnot\b|dont|don't", re.I)
_QUESTION = re.compile(r"\?|क्या|कितन|कौन|कैसे|क्यों|\bkya\b|\bkitn|\bkaun|\bkaise|\bkyon?\b|\bhow\b|\bwhat\b|\bwhich\b", re.I)

_NEXT = re.compile(
    r"अगला|अगली|अगले|दूसरा|दूसरी|दूसरे|और\s*(?:कोई|दिखा)|कोई\s*और|\bnext\b|\bagla\b|\bagli\b|\bdusra\b|\bdoosra\b|\baur\s*dikha|\bkoi\s*aur\b",
    re.I,
)
_LIKE = re.compile(
    r"पसंद\s*(?:है|आया|आ\s*गया|हैं)|अच्छा\s*(?:है|लग)|अच्छी\s*(?:है|लग)|बढ़िया\s*है|यही\s*(?:लूँगा|लूंगा|लेंगे|लूँगी|लूंगी|चाहिए|वाला)|ये\s*(?:वाला\s*)?(?:लूँगा|लूंगा|लेंगे|ले\s*लेंगे)|फ़ाइनल|फाइनल|\bpasand\s*(?:hai|aaya|aya)\b|\b(?:accha|achha|acha)\s*(?:hai|lag)\b|\byahi\b|\bfinal\b|\bi\s*like\b",
    re.I,
)
_COLOUR = re.compile(r"रंग|कलर|\bcolou?rs?\b|\brang\b|\bshade\b", re.I)
# "Another colour" without naming one. Bare "और" is left out on purpose:
# "और gold में?" names a colour and goes to the LLM.
_OTHER = re.compile(
    r"दूसरा|दूसरी|दूसरे|अगला|अगली|अगले|कोई\s*और|और\s*कोई|\bdusr[aie]\b|\bdoosr[aie]\b|\bagl[aie]\b|"
    r"\bkoi\s*aur\b|\baur\s*koi\b|\bnext\b|\banother\b|\bother\b|\bdifferent\b",
    re.I,
)
_STAFF = re.compile(r"\bstaff\b|स्टाफ़?|बात\s*करवा|बात\s*करा|बुला|executive|एग्ज़?ीक्यूटिव|एक्ज़?ीक्यूटिव|baat\s*kar", re.I)

# The mirror's quick answers (src/lib/strings.ts `chips`), word for word: one
# touch always does the same thing, without waiting for the LLM.
CHIPS: dict[str, tuple[str, dict]] = {
    label: call
    for call, labels in [
        (("record_need", {"need": "eyeglasses"}),
         ["चश्मा चाहिए", "फ्रेम दिखाइए", "और फ्रेम दिखाओ", "i need glasses", "show me frames", "show more frames"]),
        (("record_need", {"need": "sunglasses"}),
         ["sunglasses चाहिए", "sunglasses दिखाइए", "i need sunglasses", "show me sunglasses"]),
        (("record_need", {"need": "eye_test"}), ["आँखों की जाँच", "eye test"]),
        (("record_need", {"need": "browsing"}), ["बस देख रहे हैं", "just looking"]),
        (("set_preferences", {"max_price": 1000}), ["₹1,000 तक", "under ₹1,000"]),
        (("set_preferences", {"max_price": 2000}), ["₹2,000 तक", "under ₹2,000"]),
        (("set_preferences", {"max_price": 5000}), ["₹5,000 तक", "under ₹5,000"]),
        (("set_preferences", {"any_budget": True}), ["बजट कोई भी", "any budget"]),
        (("set_preferences", {"shape": "round"}), ["गोल फ्रेम", "गोल वाला दिखाओ", "round frames", "show round ones"]),
        (("set_preferences", {"shape": "aviator"}), ["aviator"]),
        (("change_budget", {}), ["बजट बढ़ाओ", "change budget"]),
        (("next_frame", {}), ["अगला दिखाओ", "और दिखाओ", "show next", "show more"]),
        (("like_frame", {}), ["ये पसंद है", "i like this"]),
        (("show_again", {}), ["शुरू से दोबारा दिखाओ", "show them again"]),
        (("finish", {}), ["बस, इतना ही", "that's all"]),
    ]
    for label in labels
}


def _norm(text: str) -> str:
    return unicodedata.normalize("NFC", text).strip().lower()


_CHIPS = {_norm(k): v for k, v in CHIPS.items()}


def fast_call(text: str, available: set[str]) -> tuple[str, dict] | None:
    """(function, arguments) for a quick answer or an unambiguous reply, else None."""
    chip = _CHIPS.get(_norm(text))
    if chip and chip[0] in available:
        return chip
    name = fast_intent(text, available)
    return (name, {}) if name else None


def fast_intent(text: str, available: set[str]) -> str | None:
    """Function to call for an unambiguous customer reply, else None."""
    t = _norm(text)
    if not t or len(t.split()) > 12:
        return None
    neg = bool(_NEG.search(t))
    question = bool(_QUESTION.search(t))

    # Colour turns: "दूसरा रंग" is the next COLOUR of this frame, never the
    # next frame. A named colour ("gold में दिखाओ") goes to the LLM.
    if _COLOUR.search(t):
        if _OTHER.search(t) and not (neg or question):
            return "next_colour" if "next_colour" in available else None
        if _NEXT.search(t):
            return None

    contrast = bool(re.search(r"\sपर\s|लेकिन|मगर|\bbut\b|\bpar\b|\blekin\b", t))
    # "See more, or show our staff?" — a bare "yes" could be either: LLM.
    if "show_staff" in available and not (neg or question or contrast or _NEXT.search(t)):
        if _STAFF.search(t):
            return "show_staff"

    if "like_frame" in available and "next_frame" in available:
        like, nxt = bool(_LIKE.search(t)), bool(_NEXT.search(t))
        # "पसंद नहीं, दूसरा दिखाइए" → next (negated like + next).
        if nxt and not (like and not neg) and not question:
            return "next_frame"
        if like and not nxt and not neg and not question:
            return "like_frame"
    return None
