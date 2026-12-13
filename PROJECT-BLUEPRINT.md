# Lapang — Project Blueprint

A self-contained technical and product specification for **Lapang** (*masa lapang*: turning the open gaps between university classes into calm, realistic assignment progress).

Live: [lapang-mauve.vercel.app](https://lapang-mauve.vercel.app) · Design: Figma **Lapang — UI Design** (`G1nt2HdLAqWAxkASQZphr4`) · Posters: [`docs/posters/`](docs/posters/)

---

## 1. Product Vision & Core Loop

**Lapang** is a schedule-centered, mobile-first Progressive Web App (PWA) for university students in Malaysia. It answers one question in under 3 seconds: **"What do I work on next?"**

### Core User Flow
1. **Start immediately (Zero Login Wall):** Local-first storage lets students and portfolio visitors use the app in 1 second, including a 1-click **"Try sample semester"** mode. Optional **Google Sign-In + Cloud Firestore** sync migrates local data to the cloud on first sign-in. A 3-step **first-run tour** points out Up Next, Lapang gaps and Reshuffle.
2. **Fast Timetable Import (`/timetable`):** Anchor weekly classes once via a unified drop/paste box (copy-paste table/HTML straight from a university portal, upload a timetable PDF or screenshot, import `.ics`, or draw on a weekly grid), plus study window, daily cap, mandatory breaks, preferred time, one-off busy blocks, and Malaysian public holidays.
3. **Add an assignment brief (`/start`):** Paste brief text (200–12,000 chars), upload a text PDF / `.docx` (extracted 100% client-side), **share a file into Lapang** from another app (PWA `share_target`), or use the manual fallback. Briefs added offline are queued and read when the connection returns.
4. **AI reads the brief (`POST /api/plan`, or the user's own model directly from the browser):** The AI extracts deliverables, due dates, rubric criteria + exact verified source quotes, format requirements, warnings, and step-by-step hour estimates as strict JSON. A staged progress view with skeleton previews shows what is happening.
5. **Review & confirm (`/review`):** Confirm extracted due dates (with configurable buffer days), edit/reorder steps, assign owners for group work, or merge a second brief into the same plan.
6. **Deterministic scheduling (`src/lib/schedule/`):** Pure TypeScript schedules every step backward from each confirmed due date into the student's real free gaps (*lapang*), coordinated across all active plans so sessions never collide.
7. **Execute daily (`/` Now, `/week` Week, `/focus` Focus, `/plans` Plans):** Tick sessions off, run the Focus timer anchored to the step's rubric quote (screen stays awake, chime + vibration, countdown in the tab title), pull future work into today's dashed *Lapang* gaps, hit **1-tap Reshuffle** with zero guilt when behind, export to `.ics`, or copy a WhatsApp progress summary.
8. **Stay on track without effort:**
   - **"I have time"** picks the most urgent step that fits 15–90 free minutes, or offers a head start when nothing fits.
   - **Missed-session check-in** asks *Done / Partly / Skipped* for sessions that already ended and reshuffles leftovers.
   - **Local reminders** fire before sessions, with gap nudges, an optional morning plan, quiet hours and snooze.

---

## 2. Hard Rules & Non-Negotiables

- **AI boundary:** The AI **only reads briefs/timetables and returns JSON**. It never writes any part of an assignment and never suggests topics, arguments, examples, or content. All scheduling is plain deterministic code.
- **AI provider:**
  - **Lapang free AI (default):** OpenRouter, called server-side via Next.js Route Handlers with IP rate-limiting (`AI_DAILY_LIMIT_PER_IP`).
  - **Bring your own model (optional):** the user's provider (OpenRouter, OpenAI, Gemini, Groq, Ollama, Custom), called **directly from the browser** with the user's key. Prompts and answer validation are shared (`briefPipeline.ts`, `timetablePipeline.ts`, `chatJson.ts`), so both paths read briefs the same way and keep the same AI boundary.
  - A failing own model is **never** silently retried on Lapang's AI; the user chooses.
- **Zero brief & timetable persistence on server:** Pasted text, portal HTML, uploaded PDFs/DOCX, and screenshots are **never stored** on the server and **never logged**. PDF and DOCX extraction happen exclusively in the browser.
  - The service worker **never caches `/api/*`**.
  - A **shared brief** lands in a short-lived Cache Storage handoff (`lapang-share`) that is deleted as soon as `/start` reads it, and cleared on every service-worker update.
  - The `/share-target` server fallback never reads the request body.
  - Share posts are accepted only from the OS share sheet (`Sec-Fetch-Site: none | same-origin`) and are capped at 10 MB.
- **Local-First boundary:** UI components never read/write plan or timetable data in `localStorage` directly. All persistence flows through the async `StorageRepository` interface (`src/lib/storage/types.ts`) with `rev` / `updatedAt` optimistic concurrency metadata and versioned Zod schemas (`version: 1`).
  - `LocalStorageRepository` is the default.
  - `FirebaseStorageRepository` takes over after Google Sign-In (via `src/lib/auth/`).
  - **Device settings are the only exception:**
    - Theme, reminders, focus toggles and the tour flag live in `localStorage` under `lapang:v1:prefs`, validated by Zod in `src/lib/prefs.ts`.
    - The user's own AI model (`lapang:v1:ai_model`, `src/lib/ai/userModel.ts`) lives in `localStorage`, or `sessionStorage` when "remember" is off.
- **Strict key hygiene:**
  - `OPENROUTER_API_KEY` stays strictly server-only.
  - A user's own API key stays on their device: it is never sent to Lapang's server, never synced to Firestore, never included in backups and never logged. Error messages never repeat it. Plain `http://` addresses are allowed only for `localhost`, so a key is never sent unencrypted over the network.
  - Only `NEXT_PUBLIC_FIREBASE_*` web-app identifiers may reach the browser; data access is enforced by owner-scoped `firestore.rules`.
- **Localization & storage format:**
  - English UI (with Malay day-name parsing support in timetable importer).
  - Timezone: `Asia/Kuala_Lumpur` (UTC+8, no DST). Reminder scheduling converts wall-clock strings to epoch only at fire time (`toEpochMY`).
  - Display format: dates `"Thu 10 Dec"`, times `"2:00 PM"`.
  - Stored format: plain strings (`YYYY-MM-DD`, `HH:MM` 24-hour), **never** `Date` objects.
- **Mobile-first ergonomics:** Designed at `390px` width, tap targets `>= 44px`, no hover-only actions, no horizontal overflow, installable as standalone desktop & mobile PWA.

---

## 3. Design System ("Fresh Mint · Light & Charcoal Dark")

Reference Figma file: `Lapang — UI Design` (`G1nt2HdLAqWAxkASQZphr4`). All screens bind to the **Lapang Tokens** variable collection (modes: **Light**, **Dark**). `src/app/globals.css` mirrors the same names (`bg/canvas` → `--bg-canvas`). New UI is designed in Figma first.

- **Modes:** Light, Dark, or System (Settings → Appearance).
  - `THEME_BOOT_SCRIPT` sets `html[data-theme]` before first paint, so there is no flash.
  - `ThemeController` keeps the theme and `meta[name=theme-color]` in sync.
- **Flat Surface Rules:** Zero drop shadows, zero gradients, zero glassmorphism/`backdrop-blur`. Surfaces separate via crisp `1px` borders (`--border-line`) or `1.5px` brand borders and clean neutral layering. No thick side-stripe borders; use leading color dots, pills, or full borders.
- **Contrast:** WCAG AA throughout.
  - Body text `>= 4.5:1` in both modes.
  - Bright mint is reserved for **fills, borders, rings and dots**; mint **text and icons** use `--brand-teal-dark` (`text-teal-dark`).
  - Labels on mint fills use dark `--ink-on-brand`.
- **Core Color Tokens** (Light / Dark):

  | Token | Light | Dark |
  |---|---|---|
  | `--bg-canvas` | `#F5FBF7` | `#121416` |
  | `--bg-surface` | `#FFFFFF` | `#1B1E21` |
  | `--bg-muted` | `#E6F4EC` | `#25292D` |
  | `--ink-primary` | `#10231A` | `#ECEEF0` |
  | `--ink-secondary` | `#45604F` | `#AEB4BA` |
  | `--ink-subtle` | `#587466` | `#8D949B` |
  | `--ink-on-brand` | `#06281C` | `#03251A` |
  | `--brand-teal` (mint fill) | `#12B886` | `#34D399` |
  | `--brand-teal-hover` | `#0FA87A` | `#5EE0AE` |
  | `--brand-teal-dark` (mint text) | `#087A55` | `#6EE7B7` |
  | `--brand-teal-soft` | `#E3F8EE` | `#14302A` |
  | `--brand-teal-tint` (mint border) | `#9BE3C6` | `#1F5243` |
  | `--accent-lemon` / `-soft` / `-ink` | `#FFD43B` / `#FFF6CC` / `#7A5A00` | `#FFD43B` / `#3A3110` / `#FFE27A` |
  | `--border-line` / `--border-strong` | `#D5E6DC` / `#BCD4C6` | `#2C3136` / `#3E444A` |
  | `--class-bg` / `-border` / `-ink` | `#E5ECE8` / `#C8D6CE` / `#33463C` | `#1F2327` / `#30363C` / `#C9CFD5` |
  | `--urgent` (amber) | `#B45309` | `#F2A54A` |
  | `--danger` (red) | `#C62828` | `#F87171` |

  Urgent and danger each also have `-bg`, `-border` and `-ink` variants. `--scrim` is the sheet overlay, and `--info-bg` / `--info-ink` style informational notes.
- **Lemon accent:** Reserved for quick-win moments (the *I have time* button, poster highlights). Never used for urgency, which stays amber.
- **Course Accent Palette (8 flat hues, excluding Amber & Red):** `teal` (default), `ocean`, `plum`, `emerald`, `rose`, `indigo`, `cocoa`, `slate`. Each has `dot` / `bg` / `border` / `ink` CSS variables per mode (`--course-{key}-{field}`), referenced from `src/lib/courseColors.ts`.
- **Typography:**
  - UI & Headings: **Plus Jakarta Sans** (`400`–`800`, `-0.02em` display tracking).
  - Times, dates, durations, rubric weights: **Roboto Mono** (`400`–`700`, `tabular-nums`).
- **Brand assets:** App icon `public/icon.svg` / `icon-maskable.svg` / `apple-touch-icon.png` ("L + Next": mint tile, white L monogram, lemon "next" dot; the in-app mark in `app-shell.tsx` uses the same artwork). Posters in 16:9 and 9:16 live in `docs/posters/` and are built from live app screens in Figma.

---

## 4. Tech Stack & Directory Layout

- **Framework:** Next.js 16 (App Router, `src/`, TypeScript strict), React 19
- **Styling:** Tailwind CSS v4 (`@theme inline` over CSS variables), `clsx`, `tailwind-merge`
- **Validation & Time:** `zod` v4, `date-fns` v4
- **UI Primitives:** `lucide-react`, `vaul` (mobile drawers), `sonner` (toasts)
- **Client Document Parsing:** `pdfjs-dist` (PDF), `jszip` (lightweight `.docx` XML extraction)
- **Cloud (optional):** Firebase Auth (Google Sign-In) + Cloud Firestore (Spark plan)
- **PWA:** Hand-written service worker (`public/sw.js`), Web App Manifest with `share_target`, Notifications API, Screen Wake Lock API
- **Testing & Lint:** Vitest, ESLint (`eslint-config-next`, React Compiler rules)
- **Hosting:** Vercel (Framework Preset: Next.js), deploys on push to `main`

```text
public/
├── sw.js                                 # Offline shell (per-build cache), share_target intake, notification clicks
├── icon.svg / icon-maskable.svg          # "L + Next" app icons (+ apple-touch-icon.png)
└── pdf.worker.min.mjs                    # pdf.js worker (copied on postinstall)
docs/posters/                             # 16:9 + 9:16 promotional posters (exported from Figma)
src/
├── app/
│   ├── layout.tsx                        # Fonts, PWA metadata, theme boot script, ThemeController, SW register
│   ├── globals.css                       # Fresh Mint light + charcoal dark tokens, skeleton shimmer, flat utilities
│   ├── manifest.ts                       # Installable PWA manifest + share_target (POST /share-target)
│   ├── share-target/route.ts             # Server fallback when no SW: redirects without reading the body
│   ├── (app)/
│   │   ├── layout.tsx / app-shell.tsx    # Responsive AppShell, offline banner, reminder scheduler
│   │   ├── page.tsx                      # Now: Up Next, timeline + Lapang gaps, Reshuffle, I have time, check-in, tour
│   │   ├── focus/page.tsx                # Focus timer: wake lock, chime/vibrate, tab-title countdown, finish choices
│   │   ├── week/page.tsx                 # Week: 3D/7D schedule grid + busy blocks
│   │   ├── plans/                        # Plans list + detail, rubric, .ics export, WhatsApp copy
│   │   ├── start/page.tsx                # Add brief: paste, PDF, .docx, shared file, offline queue, reading progress
│   │   ├── review/page.tsx               # Review Brief (AI breakdown + fit preview)
│   │   ├── timetable/page.tsx            # Timetable: fast 2-tier importer + grid + boundaries
│   │   ├── settings/page.tsx             # Sync, AI model link, appearance, reminders, focus prefs, backup/restore, reset
│   │   └── settings/ai/page.tsx          # Bring your own AI model (provider, key, model, test)
│   └── api/
│       ├── health/route.ts               # Liveness check
│       ├── plan/route.ts                 # Stateless OpenRouter brief reader + IP rate limit
│       └── timetable/parse/route.ts      # Stateless OpenRouter fallback timetable parser (text/image)
├── components/
│   ├── providers/lapang-provider.tsx     # App state, repository switching (local ↔ Firebase), mutations
│   ├── pwa/                              # ThemeController, ServiceWorkerRegister (production only)
│   ├── settings/prefs-sections.tsx       # Appearance, Reminders, Focus settings sections
│   ├── settings/ai-model-settings.tsx    # Own-model form (provider pills, key, model list, test, remove)
│   ├── ai/ai-model-ui.tsx                # "Which model" chip, own-model error banner, settings link
│   ├── ux/                               # Quick pick, check-in, tour, reading progress, focus panels,
│   │                                     #   offline banner, reminder scheduler, sheet frame
│   ├── schedule-sheet.tsx                # Session detail / move sheet
│   └── color-swatch-picker.tsx, sliding-segmented.tsx
└── lib/
    ├── dates.ts                          # Asia/Kuala_Lumpur YYYY-MM-DD / HH:MM helpers + toEpochMY
    ├── prefs.ts                          # Zod-validated device preferences (theme, reminders, focus, tour)
    ├── theme.ts                          # Theme resolution, boot script, theme-color values
    ├── courseColors.ts                   # 8 course color tokens (CSS variables) & auto-assignment
    ├── hooks/                            # use-prefs, use-online, use-wake-lock, use-document-title
    ├── pwa/shared-brief.ts               # Reads + deletes the share_target handoff
    ├── reminders/plan.ts                 # Pure reminder planner (session, gap, morning; quiet hours)
    ├── schedule/                         # Pure deterministic 2-phase backward scheduler
    │   ├── types.ts                      # Single source of truth Zod schemas (TimetableData, PlanData)
    │   ├── time.ts                       # Minute arithmetic + 15-min grid snapping
    │   ├── freeTime.ts                   # Free blocks per day (studyWindow - classes - busy - reserved)
    │   ├── allocate.ts                   # Phase 1: backward hour allocation from due_date - bufferDays
    │   ├── layout.ts                     # Phase 2: place sessions into blocks with breaks & preferredTime
    │   ├── schedule.ts                   # Orchestrator
    │   ├── multiPlan.ts                  # Cross-plan collision-free re-planning & Reshuffle
    │   ├── move.ts                       # Single-session move & "+ Pull into Lapang gap"
    │   ├── sessionIndex.ts               # Flat session index + focus deep links
    │   ├── quickPick.ts                  # "I have time" ranking, head starts, place-at-now
    │   └── missed.ts                     # Missed sessions for the check-in sheet
    ├── timetable/                        # Two-tier timetable importer (parseIcs, parseText, types)
    ├── ai/                               # Prompts, lenient Zod schemas, quote verifier, and:
    │   ├── chatJson.ts                   #   shared OpenAI-compatible JSON call + plain-language errors
    │   ├── openrouter.ts                 #   Lapang's server AI (OpenRouter + IP rate limit)
    │   ├── providers.ts, userModel.ts    #   own-model presets and device-only settings
    │   ├── runAi.ts                      #   browser entry: own model or Lapang's API routes
    │   └── briefPipeline.ts, timetablePipeline.ts  # prompts + answer checks shared by both paths
    ├── storage/                          # Async persistence layer
    │   ├── types.ts                      # StorageRepository interface + rev/updatedAt envelope
    │   ├── localRepo.ts                  # LocalStorage implementation (default)
    │   ├── firebaseRepo.ts               # Cloud Firestore implementation (after Google Sign-In)
    │   ├── backup.ts                     # lapang-backup-YYYY-MM-DD.json validated export/import
    │   ├── draft.ts                      # Brief review draft handoff
    │   ├── sampleData.ts                 # Realistic Malaysian uni sample semester
    │   └── index.ts                      # Local repository factory
    ├── auth/index.ts                     # Firebase Google Sign-In session adapter
    ├── firebase/client.ts                # Lazy Firebase app init (only when configured)
    ├── calendar/ics.ts                   # RFC 5545 .ics plan exporter
    ├── docs/extract.ts                   # Client-side PDF & DOCX text extractors
    ├── holidays/malaysia.ts              # Malaysian national public holidays
    └── whatsappSummary.ts                # WhatsApp group progress summary text
supabase/schema.sql                       # Alternative Postgres schema (not used by the live app)
firestore.rules                           # Owner-scoped Firestore security rules
tests/                                    # Vitest suites (scheduler, timetable, AI, export, foundation, UX features)
```

---

## 5. Vertical-Slice Build Roadmap

Keep `npm run lint`, `npm run test`, and `npm run build` green at every slice:

1. **Slice 1 — Foundation:** Scaffold Next.js 16 + Tailwind v4 + Vitest, design tokens, PWA manifest, `TimetableData` & `PlanData` Zod schemas, async `StorageRepository` (`localRepo` + backup + sample data), auth boundary, and responsive `AppShell`.
2. **Slice 2 — Deterministic Scheduler Core:** Build `dates.ts`, `src/lib/schedule/*` (2-phase backward allocator, layout, multi-plan collision-free reshuffle, pull-into-gap), and comprehensive Vitest unit tests.
3. **Slice 3 — Fast Timetable Import & Boundaries (`/timetable`):** Build Tier-1 deterministic `.ics` + Malaysian uni portal HTML/text parser, Tier-2 OpenRouter fallback (`POST /api/timetable/parse`), interactive weekly schedule editor, study boundaries, and Malaysian public holidays.
4. **Slice 4 — AI Brief Reader & Review (`/start` & `/review`):** Build client-side PDF/DOCX extraction, `POST /api/plan` with rubric quote verification, editable review screen with live deterministic gap-fit preview, second-brief merge, and manual fallback.
5. **Slice 5 — Daily & Weekly Execution (`/`, `/week`, `/focus`, `/plans`):** Build the `Now` command deck (Up Next, timeline with dashed *Lapang* gaps + `+ Pull`, 1-tap Reshuffle), `3D/7D` `Week` timegrid, `Focus` timer with rubric quote anchor, and `Plan` detail with `.ics` export + WhatsApp progress summary.
6. **Slice 6 — Settings, Backup, Sync & PWA Polish (`/settings`):** Backup/restore (`lapang-backup-YYYY-MM-DD.json`), instant sample semester loader, installable PWA icons/headers, and optional Firebase Google Sign-In + Firestore sync with local→cloud migration. ✅
7. **Slice 7 — Daily UX & Offline PWA:**
   - Service worker with per-build offline shell and `share_target`.
   - Local reminders with quiet hours and snooze.
   - "I have time" quick pick with head starts.
   - Missed-session check-in.
   - Focus polish: wake lock, vibrate, tab-title countdown, finish choices.
   - AI reading progress + offline queue, and the first-run tour. ✅
8. **Slice 8 — Theming & Brand:** Light / Dark / System themes on shared Figma ↔ CSS tokens, the Fresh Mint palette with a charcoal dark mode, a lemon accent, the refreshed app icon, and 16:9 + 9:16 posters. ✅
9. **Slice 9 — Bring Your Own Model:** Six providers called directly from the browser with the user's key, device-only settings, connection and image-support test, model list, a "which model" chip on Start, and an explicit fallback to Lapang's AI when the user's model fails. ✅
