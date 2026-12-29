# Kiosk onboarding (Dec 2026)

What happens before the mirror, what is decided, and what is still to do.

## The visit

1. **Start screen.** Only the assistant (the blob), over a sky that follows the time of day and the weather. The customer touches the screen. **The camera is off.**
2. **Four questions**, by voice or touch: name, glasses or sunglasses, where they will wear them, budget.
   - **The name:** by voice, it only listens at first. Then it shows what it heard in a text box and asks if that is right: say yes, correct it by voice or by typing, or say nothing for 6 seconds (= yes). The empty box appears only if no name was heard, or in touch-only mode.
   - One-word answers count ("5000", "office", "पार्टी में"). Which words are ignored: `SAYS_NOTHING` in `voice_agent/turn_completion.py`.
   - One sentence can answer several. Nothing is asked twice. Everything can be skipped.
   - "Just show me frames" goes straight to the mirror.
   - Nobody answers: asked once more, then the mirror opens.
3. **The camera turns on** and the first frame goes on, with the reason ("for the office, under ₹2,000").
   If they told us nothing, the mirror opens with nothing selected.
4. They try, like, and choose.
5. **Phone number, only now, after they have chosen** (on the way to the staff screen, once a visit, can be skipped).
6. **Staff screen**: name, number, picks with product codes. Then everything is wiped and the camera goes off.

We do not ask for age or gender, and do not guess them from the face.

## TO DO: WhatsApp

The number is asked for so that we can message the customer on WhatsApp about the frames they chose.
**Sending is not connected.** Today the number only shows on the staff screen and is forgotten at the end of the visit: it is not sent, saved, or given to the assistant.

- **Where to connect it:** `done()` in `PhoneScreen`, `src/components/kiosk/Picks.tsx`. At that point there is the number (10 digits, no +91), `useKioskStore` → `name`, and `useUiStore` → `favourites` (picks as `frameId|variantId`; `usePicks()` turns them into products).
- **Send from a server route** (e.g. `src/app/api/whatsapp/route.ts`), so the WhatsApp key never reaches the browser.
- **To decide:** which WhatsApp provider and business number; the message text (a business usually needs an approved template to write first); whether numbers are stored, where, and for how long.
- **Consent:** the screen says "So we can message you about these frames". If the number will be used for anything else (offers, reminders), the screen has to say so and ask.
- Until this is connected, real customers would leave a number and hear nothing. Connect it, or have staff send the message by hand, before the kiosk goes live.

## To check with the shop

- `voice_agent/data/frame_uses.csv`: which frame suits office / everyday / going out, best first. **This is a first guess, not the shop's own list.** It decides which frame is shown first.

## Running it

| Setting | Where | Default |
|---|---|---|
| Shop position for the weather | `SHOP_LAT`, `SHOP_LON` in `.env.local` | Raipur |
| Start in voice or touch-only | `NEXT_PUBLIC_INPUT_MODE` = `voice` / `text` (rebuild after) | voice |

- To see any sky: `/?sky=clear|cloudy|fog|rain|storm&hour=0..24`, e.g. `/?sky=rain&hour=18.5`.
- **Weather service:** Open-Meteo, no key. Its free service is for non-commercial use, so a shop needs their paid plan or another service (`src/app/api/weather/route.ts`). Without weather the sky still follows the clock.
- **Upright or landscape:** the kiosk follows the screen by itself (turn the display in the TV's or computer's settings). The camera is a window on the live sky and shows the middle of the camera's picture: landscape, the dial is beside it and the assistant under it; upright, both are below it. Mount the camera the normal way (landscape), at eye height or on top of the TV. Sizes: `WINDOW` in `TryOnStage.tsx`, `UP_…` in `FrameWheel.tsx`.
- **On the TV:** allow camera and microphone for the kiosk address once, so customers never see the browser's question. Typing a name needs the TV's on-screen keyboard; the number pad is our own.

## Privacy

- Camera video stays on the device.
- What the customer says goes online (Sarvam: speech; Gemini: understanding), including their name. The start screen says so.
- The assistant tells customers their name is forgotten when they leave. Its log (`bot.py` console output) contains what they said, so do not keep that log on the shop's machine, or lower the log level first.
- The phone number is typed, never spoken, so it does not go to those services.

## Where things are

| | |
|---|---|
| Questions, order, wording, what to show first | `voice_agent/flow.py` (`QUESTIONS`, `HI`, `EN`, `_open`) |
| Question screen | `src/components/kiosk/Onboarding.tsx` |
| Sky | `src/components/kiosk/Sky.tsx`, `src/lib/sky.ts`, `src/hooks/useSky.ts` |
| Number and staff screens | `src/components/kiosk/Picks.tsx` |
| Reset between customers | `src/lib/resetVisit.ts` |
