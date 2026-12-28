import type { WebcamStatus } from "@/hooks/useWebcam";
import type { FramingState } from "@/hooks/useFraming";
import type { DayPart, SkyKind } from "@/lib/sky";
import type { ConversationStage, VoicePhase } from "@/store/voiceStore";
import { useKioskStore, type Lang } from "@/store/kioskStore";

/** A quick answer: text sent to the assistant, or a screen of the kiosk. */
export type Chip = string | { label: string; view: "picks" | "staff" };

type Strings = {
  welcomeTitle: string;
  touchToStart: string;
  /** On the start screen: what turns on when, and where it goes. */
  micNotice: string;
  cameraNotice: string;
  dayPart: Record<DayPart, string>;
  sky: Record<SkyKind, (part: DayPart) => string>;
  oneMoment: string;
  openingMirror: string;
  typeName: string;
  nameRight: string;
  sayAgain: string;
  next: string;
  skip: string;
  back: string;
  justShow: string;
  answerByTouch: string;
  phoneTitle: string;
  phoneBody: string;
  phoneWrong: string;
  erase: string;
  camera: Record<Exclude<WebcamStatus, "ready" | "idle" | "requesting">, { title: string; body: string }>;
  tryAgain: string;
  no3d: string;
  askStaff: string;
  preparing: string;
  hints: Partial<Record<FramingState, string>>;
  chooseFrame: string;
  colours: (n: number) => string;
  shapes: Record<string, string>;
  like: string;
  liked: string;
  myPicks: string;
  yourPicks: string;
  tapToWear: string;
  noPicks: string;
  noPicksBody: string;
  keepLooking: string;
  showStaff: string;
  remove: string;
  staffTitle: string;
  staffBody: string;
  newCustomer: string;
  resetsIn: (s: number) => string;
  stillThere: string;
  yesContinue: string;
  startOver: string;
  /** Under the voice orb. */
  phase: Record<VoicePhase, string>;
  errors: { mic: string; busy: string; offline: string; other: string };
  typeInstead: string;
  sendAgain: string;
  speak: string;
  type: string;
  typeHere: string;
  typePrefs: string;
  send: string;
  endChat: string;
  you: string;
  chips: Record<ConversationStage, Chip[]>;
};

/*
 * The chips that are plain text are sent to the assistant as if typed.
 * voice_agent/fast_intent.py knows them word for word (CHIPS): change both.
 */
const hi: Strings = {
  welcomeTitle: "चश्मा पहनकर देखिए",
  touchToStart: "शुरू करने के लिए छुएँ",
  micNotice: "छूने पर माइक चालू होगा; आपकी आवाज़ समझने के लिए इंटरनेट पर भेजी जाती है।",
  cameraNotice: "कैमरा सवालों के बाद खुलेगा, और उसका वीडियो इसी डिवाइस पर रहता है।",
  dayPart: { morning: "सुप्रभात", afternoon: "नमस्ते", evening: "शुभ संध्या", night: "नमस्ते" },
  sky: {
    clear: (part) => (part === "morning" || part === "afternoon" ? "धूप" : "साफ़ आसमान"),
    cloudy: () => "बादल",
    fog: () => "कोहरा",
    rain: () => "बारिश",
    storm: () => "तेज़ बारिश",
  },
  oneMoment: "एक पल…",
  openingMirror: "आईना खुल रहा है…",
  typeName: "या नाम यहाँ लिखिए",
  nameRight: "हाँ, सही है",
  sayAgain: "फिर से बोलें",
  next: "आगे",
  skip: "रहने दें",
  back: "पीछे",
  justShow: "सीधे फ्रेम दिखाइए",
  answerByTouch: "छूकर जवाब दें",
  phoneTitle: "आपका WhatsApp नंबर",
  phoneBody: "ताकि हम आपको इन फ्रेम के बारे में लिख सकें",
  phoneWrong: "यह नंबर सही नहीं लग रहा",
  erase: "मिटाएँ",
  camera: {
    denied: { title: "कैमरा बंद है", body: "कृपया हमारे staff को बताइए" },
    unsupported: { title: "यहाँ कैमरा नहीं खुल सकता", body: "कृपया हमारे staff को बताइए" },
    error: { title: "कैमरा नहीं खुला", body: "दोबारा कोशिश कीजिए, या हमारे staff को बताइए" },
  },
  tryAgain: "दोबारा कोशिश करें",
  no3d: "यह स्क्रीन 3D नहीं दिखा सकती",
  askStaff: "कृपया हमारे staff को बताइए",
  preparing: "चेहरा पहचानने की तैयारी",
  hints: { "no-face": "कैमरे की तरफ़ देखिए", "too-far": "थोड़ा पास आइए", "too-close": "थोड़ा पीछे हटिए" },
  chooseFrame: "फ्रेम चुनिए",
  colours: (n) => `${n} रंग`,
  shapes: { round: "गोल", square: "चौकोर", rectangular: "आयताकार", aviator: "Aviator", "cat-eye": "Cat-eye", oval: "अंडाकार" },
  like: "पसंद है",
  liked: "पसंद में है",
  myPicks: "मेरी पसंद",
  yourPicks: "आपकी पसंद",
  tapToWear: "फ्रेम छूकर दोबारा पहनिए",
  noPicks: "अभी कुछ पसंद नहीं किया",
  noPicksBody: "जो फ्रेम अच्छा लगे, उसका दिल छुएँ",
  keepLooking: "और देखें",
  showStaff: "Staff को दिखाएँ",
  remove: "हटाएँ",
  staffTitle: "यह स्क्रीन हमारे staff को दिखाइए",
  staffBody: "वे ये फ्रेम निकालकर देंगे",
  newCustomer: "नया ग्राहक",
  resetsIn: (s) => `${s} सेकंड में स्क्रीन नई हो जाएगी`,
  stillThere: "क्या आप अभी यहाँ हैं?",
  yesContinue: "हाँ, जारी रखें",
  startOver: "नए सिरे से शुरू करें",
  phase: {
    off: "बोलने के लिए छुएँ",
    connecting: "जुड़ रहे हैं…",
    listening: "सुन रहे हैं…",
    user: "सुन रहे हैं…",
    thinking: "एक पल…",
    speaking: "",
    error: "फिर से छुएँ",
  },
  errors: {
    mic: "माइक की अनुमति नहीं मिली",
    busy: "सहायक अभी व्यस्त है",
    offline: "सहायक से जुड़ नहीं पाए",
    other: "कुछ गड़बड़ हो गई",
  },
  typeInstead: "लिखकर पूछें",
  sendAgain: "फिर से कोशिश कीजिए",
  speak: "बोलें",
  type: "लिखें",
  typeHere: "यहाँ लिखिए…",
  typePrefs: "जैसे “गोल फ्रेम, ₹2000 तक”",
  send: "भेजें",
  endChat: "बातचीत ख़त्म करें",
  you: "आप",
  chips: {
    ask: [],
    greet: ["चश्मा चाहिए", "Sunglasses चाहिए", "आँखों की जाँच", "बस देख रहे हैं"],
    info: ["फ्रेम दिखाइए", "Sunglasses दिखाइए"],
    prefs: ["₹1,000 तक", "₹2,000 तक", "₹5,000 तक", "गोल फ्रेम", "Aviator", "बजट कोई भी"],
    show: ["अगला दिखाओ", "ये पसंद है", "गोल वाला दिखाओ", "बस, इतना ही"],
    end_of_list: ["शुरू से दोबारा दिखाओ", "बजट बढ़ाओ", "बस, इतना ही"],
    liked: [{ label: "Staff को दिखाएँ", view: "staff" }, "और दिखाओ", "बस, इतना ही"],
    goodbye: ["और फ्रेम दिखाओ"],
  },
};

const en: Strings = {
  welcomeTitle: "See the frames on you",
  touchToStart: "Touch to start",
  micNotice: "Touching turns the microphone on; your voice goes online to be understood.",
  cameraNotice: "The camera opens after the questions, and its video stays on this device.",
  dayPart: { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Hello" },
  sky: {
    clear: (part) => (part === "morning" || part === "afternoon" ? "sunny" : "clear"),
    cloudy: () => "cloudy",
    fog: () => "foggy",
    rain: () => "raining",
    storm: () => "stormy",
  },
  oneMoment: "One moment…",
  openingMirror: "Opening the mirror…",
  typeName: "or type your name",
  nameRight: "Yes, that's right",
  sayAgain: "Say it again",
  next: "Next",
  skip: "Skip",
  back: "Back",
  justShow: "Just show me frames",
  answerByTouch: "Answer by touch",
  phoneTitle: "Your WhatsApp number",
  phoneBody: "So we can message you about these frames",
  phoneWrong: "That number doesn't look right",
  erase: "Erase",
  camera: {
    denied: { title: "The camera is off", body: "Please tell our staff" },
    unsupported: { title: "The camera can't open here", body: "Please tell our staff" },
    error: { title: "The camera didn't open", body: "Try again, or tell our staff" },
  },
  tryAgain: "Try again",
  no3d: "This screen can't show 3D",
  askStaff: "Please tell our staff",
  preparing: "Getting ready to find your face",
  hints: { "no-face": "Look at the camera", "too-far": "Come a little closer", "too-close": "Step back a little" },
  chooseFrame: "Choose a frame",
  colours: (n) => (n === 1 ? "1 colour" : `${n} colours`),
  shapes: { round: "Round", square: "Square", rectangular: "Rectangular", aviator: "Aviator", "cat-eye": "Cat-eye", oval: "Oval" },
  like: "I like this",
  liked: "In my picks",
  myPicks: "My picks",
  yourPicks: "Your picks",
  tapToWear: "Tap a frame to wear it again",
  noPicks: "Nothing picked yet",
  noPicksBody: "Touch the heart on any frame you like",
  keepLooking: "Keep looking",
  showStaff: "Show to staff",
  remove: "Remove",
  staffTitle: "Please show this screen to our staff",
  staffBody: "They will bring these frames to you",
  newCustomer: "New customer",
  resetsIn: (s) => `The screen resets in ${s} seconds`,
  stillThere: "Are you still there?",
  yesContinue: "Yes, keep going",
  startOver: "Start over",
  phase: {
    off: "Touch to speak",
    connecting: "Connecting…",
    listening: "Listening…",
    user: "Listening…",
    thinking: "One moment…",
    speaking: "",
    error: "Touch to try again",
  },
  errors: {
    mic: "The microphone is not allowed",
    busy: "The assistant is busy right now",
    offline: "Couldn't reach the assistant",
    other: "Something went wrong",
  },
  typeInstead: "Type instead",
  sendAgain: "Please try again",
  speak: "Speak",
  type: "Type",
  typeHere: "Type here…",
  typePrefs: "Such as “round frame, under ₹2000”",
  send: "Send",
  endChat: "End the conversation",
  you: "You",
  chips: {
    ask: [],
    greet: ["I need glasses", "I need sunglasses", "Eye test", "Just looking"],
    info: ["Show me frames", "Show me sunglasses"],
    prefs: ["Under ₹1,000", "Under ₹2,000", "Under ₹5,000", "Round frames", "Aviator", "Any budget"],
    show: ["Show next", "I like this", "Show round ones", "That's all"],
    end_of_list: ["Show them again", "Change budget", "That's all"],
    liked: [{ label: "Show to staff", view: "staff" }, "Show more", "That's all"],
    goodbye: ["Show more frames"],
  },
};

const STRINGS: Record<Lang, Strings> = { hi, en };

export const useStrings = (): Strings => STRINGS[useKioskStore((s) => s.lang)];
