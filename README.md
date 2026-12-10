# Lapang

**Lapang** (*masa lapang* — open free time) is a schedule-centered, mobile-first Progressive Web App (PWA) for university students in Malaysia. It answers one question in under 3 seconds: **"What do I work on next?"**

## Core Features

- **2-Tier Fast University Timetable Importer (`/timetable`):**
  - **Tier 1 (Instant & Offline):** Parses `.ics` calendars, pasted HTML list & matrix `colspan` tables from Malaysian university portals, Bahasa Melayu + English weekdays (`Isnin–Ahad`, `Mon–Sun`), 12h/24h/military `0800-1000` times, and client-side PDF/DOCX timetables.
  - **Tier 2 (AI Fallback):** Stateless OpenRouter fallback (`POST /api/timetable/parse`) for messy text pastes or timetable screenshots.
- **Strict-Boundary AI Brief Reader (`/start` & `/review`):**
  - Client-side PDF & `.docx` extraction (`pdfjs-dist` + `jszip`).
  - `POST /api/plan` extracts deliverables, due dates, rubric criteria + **verbatim quote verification**, format rules, warnings, and step hour estimates. Never writes assignment content; **never stores or logs brief text**.
  - Editable review screen with live deterministic gap-fit preview, due-date confirmation, group-work step owners, and second-brief merging.
- **Deterministic 2-Phase Backward Scheduler (`src/lib/schedule/`):**
  - Pure TypeScript engine locked to `Asia/Kuala_Lumpur` plain strings (`YYYY-MM-DD`, `HH:MM`).
  - Schedules backward from `due_date - bufferDays` around fixed classes, Malaysian public holidays, busy blocks, mandatory breaks, and daily caps—coordinated across all active plans with **0 collisions**.
- **Daily & Weekly Execution (`/`, `/week`, `/focus`, `/plans`):**
  - **Now (`/`):** Up Next card, 1-tap zero-guilt **Reshuffle**, and chronological timeline showing fixed classes, slotted sessions, and dashed **Lapang gaps** (`+ Pull`).
  - **Week (`/week`):** Interactive `3D / 7D` visual timegrid with live current-time line.
  - **Focus (`/focus`):** Flat countdown ring anchored to the step's verified rubric quote (`Pause`, `+15m`, `Mark complete`).
  - **Plans (`/plans`):** Progress tracking, RFC 5545 **`.ics` calendar export**, and **WhatsApp group progress summary copy**.
- **Local-First & Free Firebase Cloud Sync (`/settings`):**
  - Works offline immediately with zero login wall, 1-click **Sample Malaysian Semester**, and `lapang-backup-YYYY-MM-DD.json` export/import.
  - Built behind an async `StorageRepository` contract (`rev` optimistic concurrency) with optional **Firebase Auth (Google Sign-In) + Cloud Firestore (Spark Free Plan)** sync, automatic local→cloud migration on first sign-in, and owner-scoped `firestore.rules`.

## Quick Start

```bash
npm install
cp .env.example .env.local   # Optional: set OPENROUTER_API_KEY for live AI brief/screenshot parsing
npm run dev
```

Open `http://localhost:3000` — click **Try sample semester** on the Now screen (or **Sample paste** on `/timetable` and **Sample FYP brief** on `/start`) to explore the full flow immediately, even without an API key.

## Scripts

- `npm run dev` — Start development server
- `npm run lint` — Run ESLint
- `npm run test` — Run Vitest unit test suites
- `npm run build` — Run production Next.js build
