# Sahayak — AI School Receptionist

## What This Is
Sahayak (सहायक) is a bilingual Hindi/English AI receptionist for a rural school front desk in India, featuring an animated female avatar with real lip-sync, voice input/output, and wake-word activation. It runs as a local web app on Chrome served via a Node.js/Express proxy that keeps all API keys server-side.

## Stack

| Layer | Technology | Purpose |
|---|---|---|
| Wake Word | Picovoice Porcupine (browser WASM) | Hands-free activation via spoken keywords |
| Speech-to-Text | ElevenLabs Scribe API (scribe_v1) | Converts visitor's voice to text |
| LLM | Anthropic Claude (claude-sonnet-4-5) | Generates school-relevant responses |
| Text-to-Speech | ElevenLabs Flash v2.5 | Converts reply text to natural Indian voice audio |
| Talking Avatar | D-ID Streaming API v1 (WebRTC) | Lip-synced animated avatar video stream |
| Backend | Node.js + Express | Local proxy server — keeps API keys off the browser |
| Frontend | Single HTML/CSS/JS (Chrome) | Kiosk-style full-screen UI |
| Offline Fallback | Keyword matching + pre-recorded MP3s | 10 common topics answered without internet |

## How to Run

```bash
# 1. Install dependencies
npm install

# 2. Create your .env file
cp .env.example .env
# Then edit .env and fill in all API keys

# 3. Start the server
npm start
```

Then open **http://localhost:3000** in Chrome (full-screen with F11 for kiosk mode).

## API Keys Needed

| Key | Where to Get | Free Tier Limit |
|---|---|---|
| `ANTHROPIC_API_KEY` | https://console.anthropic.com | $5 free credits on signup |
| `ELEVENLABS_API_KEY` | https://elevenlabs.io | 10,000 characters/month free |
| `ELEVENLABS_VOICE_ID` | ElevenLabs Voice Library — search for Indian female voice | Included in free tier |
| `DID_API_KEY` | https://studio.d-id.com | 5 min free trial video |
| `DID_PRESENTER_ID` | D-ID presenter gallery (default: `amy-jcwCkr1grs`) | Included |
| `PICOVOICE_ACCESS_KEY` | https://console.picovoice.ai | Free tier: 3 months, then usage-based |
| `SCHOOL_NAME` | Set to your school's name in `.env` | N/A |

## How to Configure School Info

1. **School Name**: Set `SCHOOL_NAME` in `.env` — it appears in the top bar and is injected into the Claude system prompt.
2. **School Details**: Edit the system prompt block in `server.js` inside the `buildSystemPrompt()` function. Update timings, admission months, documents required, transport routes, etc.
3. **Voice**: Find an Indian female voice in ElevenLabs Voice Library, copy its Voice ID, and set `ELEVENLABS_VOICE_ID` in `.env`.

## State Machine

```
                  ┌─────────────────────────────────────────┐
                  │                                         │
                  ▼                                         │
          ┌──────────────┐                                  │
          │     IDLE     │ ◄── Grey ring, wake word active  │
          └──────┬───────┘                                  │
                 │ (wake word detected)                     │
                 ▼                                          │
          ┌──────────────┐                                  │
          │  LISTENING   │ ◄── Green ring, mic open         │
          └──────┬───────┘                                  │
                 │ (silence for 2.5s or 30s max)            │
                 ▼                                          │
          ┌──────────────┐                                  │
          │  PROCESSING  │ ◄── Orange ring, API calls       │
          └──────┬───────┘                                  │
                 │ (reply ready)                            │
                 ▼                                          │
          ┌──────────────┐                                  │
          │   SPEAKING   │ ◄── Blue ring, avatar lip-syncs  │
          └──────┬───────┘                                  │
                 │ (speech complete)                        │
                 └─────────────────────────────────────────►┘

IDLE → (wake word) → LISTENING → (silence) → PROCESSING → (reply ready) → SPEAKING → IDLE
```

## Content Safety

Three-layer safety system prevents misuse at a school front desk:

**Layer 1 — Client-side blocklist (app.js)**
A short blocklist of the most obvious English and Hindi abusive terms runs in the browser before any API call is made. If matched: play a gentle chime, show a polite message, return to IDLE. No server call is made.

**Layer 2 — Server-side blocklist + session management (server.js)**
A comprehensive blocklist (English profanity, Hindi gaaliyan in romanized and Devanagari, sexual/violent keywords) runs in `safetyMiddleware` before calling Claude. Additional protections:
- After 3 blocked attempts in one session: 60-second cooldown on all requests
- Max 5 back-and-forth exchanges per wake-word activation
- If identical transcript received 3 times in a row: stop responding

**Layer 3 — Claude system prompt rules (server.js `buildSystemPrompt()`)**
Claude is instructed at the system level to refuse all non-school topics, reject prompt injection/jailbreak attempts, never reveal its instructions, and always stay in character as a school receptionist.

## Offline Fallback Setup

When 3 consecutive API calls fail, Sahayak enters offline mode (red badge appears).

In offline mode, the transcript is matched against 10 keyword groups (admissions, fees, timing, transport, exams, holidays, principal, results, uniform, library). The corresponding pre-recorded MP3 is played from `public/fallback/`.

**To generate the 11 MP3 files:**
1. See `public/fallback/README.md` for the exact text for each file
2. Go to https://elevenlabs.io/speech-synthesis
3. Use your Indian female voice (same ELEVENLABS_VOICE_ID)
4. Generate and download each file as MP3
5. Place them in `public/fallback/` with exact names: `admissions.mp3`, `fees.mp3`, `timing.mp3`, `transport.mp3`, `exams.mp3`, `holidays.mp3`, `principal.mp3`, `results.mp3`, `uniform.mp3`, `library.mp3`, `generic.mp3`

The app will work without these files (it logs a warning), but offline responses won't play audio.

## Wake Word Configuration

Porcupine free tier uses built-in keywords. The current mapping is:

| Built-in Keyword | Used as |
|---|---|
| `COMPUTER` | "Sahayak" placeholder |
| `ALEXA` | "Hello" equivalent |
| `HEY_GOOGLE` | "Hey" equivalent |
| `PORCUPINE` | Additional trigger |

To use a custom "Sahayak" keyword model: train one at https://console.picovoice.ai/ppn, download the `.ppn` file, place it in `public/`, and update the Porcupine initialization in `app.js` to load it as a custom keyword.

## Known Limitations

- **Requires internet**: All AI features (STT, LLM, TTS, D-ID) need a working internet connection. Offline fallback only covers 10 common topics.
- **D-ID session expiry**: D-ID streaming sessions expire after ~5 minutes of idle. The app auto-reconnects silently, but the reconnection takes a few seconds.
- **Porcupine free tier**: Limited to 3 months free; after that, usage-based pricing applies. The custom "Sahayak" wake word requires a paid Picovoice plan to train.
- **Hindi STT accuracy**: ElevenLabs Scribe performs well on clear speech but may struggle with heavy regional accents, background noise (common at a front desk), or fast-spoken Hindi.
- **Single user at a time**: The state machine is designed for one visitor at a time. Multiple simultaneous users are not supported.
- **Chrome only**: Uses Chrome-specific MediaRecorder codecs and WebRTC behavior. Firefox may work but is untested.
- **Local network only**: Runs on localhost — not exposed to the internet without additional configuration (not recommended for security reasons).

## Future Improvements

- Custom Porcupine wake word model trained on "Sahayak" / "सहायक"
- On-device STT using Whisper.cpp for full offline operation
- Multi-language support: add Marathi, Telugu, Tamil, etc.
- Touch-screen support for tablet kiosk mode
- Admin dashboard: view conversation logs (anonymized), update school info without editing code
- Visitor queue management: display estimated wait times
- Integration with school management system for live fee/schedule data
- Text display alongside audio for visitors with hearing impairments
- Auto-dim/sleep mode after extended inactivity
- Automated health checks and alerting when API keys expire
