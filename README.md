# Lapang

![Lapang — Know what to work on next.](docs/posters/lapang-poster-16x9.png)

**Lapang** (*masa lapang*, meaning open free time) is a schedule-centered, mobile-first Progressive Web App (PWA) for university students in Malaysia. It answers one question in under 3 seconds: **"What do I work on next?"**

**Live app:** [lapang-mauve.vercel.app](https://lapang-mauve.vercel.app). Free, no sign-up, and installable as an app.

## Core Features

- **2-Tier Fast University Timetable Importer (`/timetable`):**
  - **Tier 1 (Instant & Offline):** Parses `.ics` calendars, pasted HTML list & matrix `colspan` tables from Malaysian university portals, Bahasa Melayu + English weekdays (`Isnin–Ahad`, `Mon–Sun`), 12h/24h/military `0800-1000` times, and client-side PDF/DOCX timetables.
  - **Tier 2 (AI Fallback):** Stateless OpenRouter fallback (`POST /api/timetable/parse`) for messy text pastes or timetable screenshots.
- **Strict-Boundary AI Brief Reader (`/start` & `/review`):**
  - Client-side PDF & `.docx` extraction (`pdfjs-dist` + `jszip`).
  - `POST /api/plan` extracts deliverables, due dates, rubric criteria + **verbatim quote verification**, format rules, warnings, and step hour estimates. Never writes assignment content; **never stores or logs brief text**.
  - Staged **reading progress** with skeleton previews while the AI reads. Briefs added while offline are **queued and read automatically** when the connection returns.
  - Editable review screen with live deterministic gap-fit preview, due-date confirmation, group-work step owners, and second-brief merging.
- **Bring your own AI model (`/settings/ai`):**
  - Read briefs and timetables with your own **OpenRouter, OpenAI, Gemini, Groq, Ollama** or any **OpenAI-compatible** model, using your own API key.
  - The browser calls the provider **directly**: the key and the brief never reach Lapang's server, and the key is never synced to your account. It is kept on this device only (or only for this tab).
  - *Test connection* checks the key and model and whether the model can read timetable screenshots; *Load list* fetches the provider's models.
  - If your model fails, Lapang shows why and lets you choose: fix it, or read that one brief with Lapang's free AI. It never falls back silently.
- **Deterministic 2-Phase Backward Scheduler (`src/lib/schedule/`):**
  - Pure TypeScript engine locked to `Asia/Kuala_Lumpur` plain strings (`YYYY-MM-DD`, `HH:MM`).
  - Schedules backward from `due_date - bufferDays` around fixed classes, Malaysian public holidays, busy blocks, mandatory breaks, and daily caps, coordinated across all active plans with **0 collisions**.
- **Daily & Weekly Execution (`/`, `/week`, `/focus`, `/plans`):**
  - **Now (`/`):** Up Next card, 1-tap zero-guilt **Reshuffle**, and a chronological timeline showing fixed classes, slotted sessions, and dashed **Lapang gaps** (`+ Pull`).
  - **"I have time" quick pick:** Choose 15m–90m and Lapang picks the most urgent step that fits. If nothing fits, it offers a **head start** on the most urgent step without moving its planned session.
  - **Missed-session check-in:** Sessions that already ended get a quick *Done / Partly / Skipped* sheet; leftovers are reshuffled automatically.
  - **Week (`/week`):** Interactive `3D / 7D` visual timegrid with live current-time line.
  - **Focus (`/focus`):** Flat countdown ring anchored to the step's verified rubric quote, with a **keep-screen-awake** lock, end chime, vibration, a countdown in the tab title, and a time's-up choice (*Step complete*, *+15 minutes*, *Not finished yet*).
  - **Plans (`/plans`):** Progress tracking, RFC 5545 **`.ics` calendar export**, and **WhatsApp group progress summary copy**.
- **Reminders (`/settings`):** Local notifications before each session, optional free-gap nudges and a morning plan, configurable lead time (5/10/15 min), quiet hours, and **Start focus / Snooze** actions.
- **Installable, Offline-First PWA:**
  - Service worker (`public/sw.js`) caches the app shell per build, so visited pages work offline with an offline banner. `/api/*` is never cached.
  - **Share to Lapang:** Share a PDF, `.docx`, or text from another app straight into *Add brief* (PWA `share_target`).
- **Light, Dark & System Themes:** Cheerful **Fresh Mint** palette with a neutral charcoal dark mode, applied before first paint (no flash).
- **First-Run Tour:** A 3-step spotlight tour of Up Next, Lapang gaps and Reshuffle. It can be replayed from Settings.
- **Local-First & Free Firebase Cloud Sync (`/settings`):**
  - Works offline immediately with zero login wall, 1-click **Sample Malaysian Semester**, and `lapang-backup-YYYY-MM-DD.json` export/import.
  - Built behind an async `StorageRepository` contract (`rev` optimistic concurrency) with optional **Firebase Auth (Google Sign-In) + Cloud Firestore (Spark Free Plan)** sync, automatic local→cloud migration on first sign-in, and owner-scoped `firestore.rules`.

## Quick Start

```bash
npm install
cp .env.example .env.local   # Optional: set OPENROUTER_API_KEY for live AI brief/screenshot parsing
npm run dev
```

Open `http://localhost:3000` and click **Try sample semester** on the Now screen (or **Sample paste** on `/timetable` and **Sample FYP brief** on `/start`) to explore the full flow immediately, even without an API key.

> The service worker registers **only in production builds**. To try offline mode and reminders locally, run `npm run build && npm start`. Share-to-Lapang appears only after the app is installed.

## Environment Variables

See `.env.example`. All are optional for local exploration.

| Variable | Where | Purpose |
|---|---|---|
| `OPENROUTER_API_KEY` | Server only | AI brief & timetable reading |
| `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL` | Server only | Model routing |
| `AI_DAILY_LIMIT_PER_IP` | Server only | Per-IP daily AI request cap |
| `NEXT_PUBLIC_FIREBASE_*` | Browser (public IDs) | Optional Google Sign-In + Firestore sync; secured by `firestore.rules` |

## Scripts

- `npm run dev`: Start the development server
- `npm run lint`: Run ESLint
- `npm run test`: Run the Vitest unit test suites (79 tests)
- `npm run build`: Run a production Next.js build
- `npm start`: Serve the production build (enables the service worker)

## Deployment

Lapang deploys to **Vercel** from `main`. Every push to `main` triggers a production deploy.

- In the Vercel project settings, **Framework Preset must be `Next.js`** with no Output Directory override. Otherwise only `public/` is served and every route returns 404.
- Set the environment variables above in *Project → Settings → Environment Variables*.
- Each build stamps `NEXT_PUBLIC_BUILD_ID`, and the service worker is registered as `/sw.js?v=<build>`, so installed apps pick up a fresh offline cache on every deploy.
- **Security & Firestore rules:** `next.config.ts` serves a strict CSP (no `unsafe-eval`), HSTS, `X-Frame-Options: DENY`, and `Permissions-Policy`, and `/api/*` routes enforce same-origin checks and trusted edge IP rate limiting. When `firestore.rules` changes, republish it in *Firebase Console → Firestore Database → Rules* (enforces owner-only access, field allowlists, type checks, and monotonic `rev` updates).

## Known Limitations

- **Reminders** are delivered only while Lapang is open (a background tab or installed app window counts). Delivery with the app fully closed would need a push server.
- **Your own model** must allow browser calls (all five presets do). Ollama must be started with `OLLAMA_ORIGINS` set to the site's address, and works only in browsers that allow pages to reach `localhost`.
- **Offline** covers pages you have already visited since the last deploy. Reading a new brief with AI needs a connection; it is queued until you are back online.

## Design & Posters

- Figma source of truth: **Lapang — UI Design** (file key `G1nt2HdLAqWAxkASQZphr4`). Every screen uses the **Lapang Tokens** variable collection, with Light and Dark modes mirrored in `src/app/globals.css`.
- Promotional posters (exported from the same Figma file):
  - 16:9 (1920×1080): [`docs/posters/lapang-poster-16x9.png`](docs/posters/lapang-poster-16x9.png)
  - 9:16 (1080×1920): [`docs/posters/lapang-poster-9x16.png`](docs/posters/lapang-poster-9x16.png)

See [`PROJECT-BLUEPRINT.md`](PROJECT-BLUEPRINT.md) for the full product spec, hard rules, design tokens and directory layout.
