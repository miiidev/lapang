# Lapang — Project Blueprint

A self-contained technical and product specification for **Lapang** (*masa lapang* — turning the open gaps between university classes into calm, realistic assignment progress).

---

## 1. Product Vision & Core Loop

**Lapang** is a schedule-centered, mobile-first Progressive Web App (PWA) for university students in Malaysia. It answers one question in under 3 seconds: **"What do I work on next?"**

### Core User Flow
1. **Start immediately (Zero Login Wall):** Local-first storage (`IndexedDB` / `localStorage`) lets students and portfolio visitors use the app in 1 second—including a 1-click **"Load sample semester"** mode—behind an async repository contract ready for drop-in Supabase + Google OAuth cloud sync.
2. **Fast Timetable Import (`/timetable`):** Anchor weekly classes once via a unified drop/paste box (copy-paste table/HTML straight from a university portal, upload a timetable PDF or screenshot, import `.ics`, or draw on a weekly grid), plus study window, daily cap, mandatory breaks, preferred time, one-off busy blocks, and Malaysian public holidays.
3. **Add an assignment brief (`/start`):** Paste brief text (200–12,000 chars) or upload a text PDF / `.docx` (extracted 100% client-side in the browser), or use the manual fallback.
4. **AI reads the brief (`POST /api/plan`):** OpenRouter extracts deliverables, due dates, rubric criteria + exact verified source quotes, format requirements, warnings, and step-by-step hour estimates as strict JSON.
5. **Review & confirm (`/review`):** Confirm extracted due dates (with configurable buffer days), edit/reorder steps, assign owners for group work, or merge a second brief into the same plan.
6. **Deterministic scheduling (`src/lib/schedule/`):** Pure TypeScript schedules every step backward from each confirmed due date into the student's real free gaps (*lapang*)—coordinated across all active plans so sessions never collide.
7. **Execute daily (`/` Now, `/week` Week, `/plans` Plans):** Tick sessions off, run the built-in Focus timer anchored to the step's rubric quote, pull future work into today's dashed *Lapang* gaps, hit **1-tap Reshuffle** with zero guilt when behind, export to `.ics`, or copy a WhatsApp progress summary.

---

## 2. Hard Rules & Non-Negotiables

- **AI boundary:** The AI **only reads briefs/timetables and returns JSON**. It never writes any part of an assignment and never suggests topics, arguments, examples, or content. All scheduling is plain deterministic code.
- **AI provider:** OpenRouter only (called server-side via Next.js Route Handlers with IP rate-limiting).
- **Zero brief & timetable persistence on server:** Pasted text, portal HTML, uploaded PDFs/DOCX, and screenshots are **never stored** on the server and **never logged**. PDF and DOCX extraction happen exclusively in the browser.
- **Cloud-ready Local-First boundary:** UI components never read/write `localStorage` directly. All persistence flows through the async `StorageRepository` interface (`src/lib/storage/types.ts`) with `rev` / `updatedAt` optimistic concurrency metadata and Postgres `jsonb`-compatible Zod schemas (`version: 1`), plus a `SessionAuthAdapter` (`src/lib/auth/`) so adding Supabase Auth + Postgres RLS later is a 1-file adapter swap.
- **Strict key hygiene:**
  - `OPENROUTER_API_KEY` stays strictly server-only.
  - When Supabase sync is enabled later, only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may reach the browser—never the service role key.
- **Localization & storage format:**
  - English UI (with Malay day-name parsing support in timetable importer).
  - Timezone: `Asia/Kuala_Lumpur` (UTC+8, no DST).
  - Display format: dates `"Thu 10 Dec"`, times `"2:00 PM"`.
  - Stored format: plain strings (`YYYY-MM-DD`, `HH:MM` 24-hour), **never** `Date` objects.
- **Mobile-first ergonomics:** Designed at `390px` width, tap targets `>= 44px`, no hover-only actions, no horizontal overflow, installable as standalone desktop & mobile PWA.

---

## 3. Design System ("Modern Flat · Deep Teal & Slate")

Reference Figma file: `Lapang — UI Design` (`G1nt2HdLAqWAxkASQZphr4`).

- **Mode:** Light-only high-contrast daylight UI (WCAG AA `>= 4.5:1` body text, zero cream/beige background).
- **Flat Surface Rules:** Zero drop shadows, zero gradients, zero glassmorphism/`backdrop-blur`. Surfaces separate via crisp `1px` (`#D6E0E4`) or `1.5px` (`#0D7482`) solid borders and clean neutral layering. No thick side-stripe borders; use leading color dots, pills, or full borders.
- **Core Color Tokens:**
  - Canvas `--bg-canvas`: `#F4F7F8`
  - Surface `--bg-surface`: `#FFFFFF`
  - Muted Layer `--bg-muted`: `#E8EFF1`
  - Primary Ink `--ink-primary`: `#0F1F24`
  - Secondary Ink `--ink-secondary`: `#4B6168`
  - Subtle Ink `--ink-subtle`: `#627880`
  - Deep Teal Primary `--brand-teal`: `#0D7482` (`--brand-teal-hover`: `#0A5E6A`, `--brand-teal-dark`: `#094E59`, `--brand-teal-soft`: `#E4F4F6`)
  - Borders `--border-line`: `#D6E0E4` (`--border-strong`: `#BFCFD5`)
  - Fixed Classes Slate `--class-bg`: `#E3E9EE` (`--class-border`: `#C9D4DD`, `--class-ink`: `#334155`)
  - Urgency Amber `--urgent`: `#B45309` (`--urgent-bg`: `#FEF5E7`, `--urgent-border`: `#F2D29B`, `--urgent-ink`: `#7A3A06`)
  - Danger Red `--danger`: `#C62828` (`--danger-bg`: `#FEF2F2`, `--danger-border`: `#F5C2C2`, `--danger-ink`: `#991B1B`)
- **Course Accent Palette (8 flat hues, excluding Amber & Red):**
  - `teal` (`#0D7482`, default), `ocean` (`#0284C7`), `plum` (`#7C3AED`), `emerald` (`#059669`), `rose` (`#DB2777`), `indigo` (`#4F46E5`), `cocoa` (`#9A5B25`), `slate` (`#475569`).
- **Typography:**
  - UI & Headings: **Plus Jakarta Sans** (`400`–`800`, `-0.02em` display tracking).
  - Times, dates, durations, rubric weights: **Roboto Mono** (`400`–`700`, `tabular-nums`).

---

## 4. Tech Stack & Directory Layout

- **Framework:** Next.js 16 (App Router, `src/`, TypeScript strict), React 19
- **Styling:** Tailwind CSS v4, `clsx`, `tailwind-merge`
- **Validation & Time:** `zod` v4, `date-fns` v4
- **UI Primitives:** `lucide-react`, `vaul` (mobile drawers), `sonner` (toasts)
- **Client Document Parsing:** `pdfjs-dist` (PDF), `jszip` (lightweight `.docx` XML extraction)
- **Testing & Lint:** Vitest, ESLint (`eslint-config-next`)

```text
src/
├── app/
│   ├── layout.tsx                        # Plus Jakarta Sans + Roboto Mono, PWA metadata, providers
│   ├── globals.css                       # Deep Teal & Slate tokens + flat utility classes
│   ├── manifest.ts                       # Installable desktop + mobile PWA manifest
│   ├── (app)/
│   │   ├── layout.tsx                    # Responsive AppShell (bottom nav mobile / sidebar desktop)
│   │   ├── page.tsx                      # 01 · Now (Daily Command Deck + 1-tap Reshuffle + Lapang gaps)
│   │   ├── focus/page.tsx                # 05 · Focus Mode (Execution timer + rubric quote anchor)
│   │   ├── week/page.tsx                 # 02 · Week (3D/7D schedule grid + busy blocks)
│   │   ├── plans/                        # Plans list + Plan detail, rubric, .ics export, WhatsApp copy
│   │   ├── start/page.tsx                # Add brief (paste, PDF, .docx, sample brief, manual)
│   │   ├── review/page.tsx               # 04 · Review Brief (AI breakdown + fit preview)
│   │   ├── timetable/page.tsx            # 03 · Timetable (Fast 2-tier importer + grid + boundaries)
│   │   └── settings/page.tsx             # Backup/restore JSON, sync readiness, preferences, reset
│   └── api/
│       ├── health/route.ts               # Liveness check
│       ├── plan/route.ts                 # Stateless OpenRouter brief reader + IP rate limit
│       └── timetable/parse/route.ts      # Stateless OpenRouter fallback timetable parser (text/image)
└── lib/
    ├── dates.ts                          # Asia/Kuala_Lumpur YYYY-MM-DD / HH:MM helpers
    ├── courseColors.ts                   # 8 flat course color tokens & auto-assignment by course code
    ├── schedule/                         # Pure deterministic 2-phase backward scheduler
    │   ├── types.ts                      # Single source of truth Zod schemas (TimetableData, PlanData)
    │   ├── time.ts                       # Minute arithmetic + 15-min grid snapping
    │   ├── freeTime.ts                   # Free blocks per day (studyWindow - classes - busy - reserved)
    │   ├── allocate.ts                   # Phase 1: backward hour allocation from due_date - bufferDays
    │   ├── layout.ts                     # Phase 2: place sessions into blocks with breaks & preferredTime
    │   ├── schedule.ts                   # Orchestrator
    │   ├── multiPlan.ts                  # Cross-plan collision-free re-planning & Reshuffle
    │   └── move.ts                       # Single-session move & "+ Pull into Lapang gap"
    ├── timetable/                        # Two-tier Fast University Timetable Importer
    │   ├── parseIcs.ts                   # Tier 1a: RFC 5545 .ics recurring class extractor
    │   ├── parseText.ts                  # Tier 1b: HTML table / portal text heuristic parser (EN + BM)
    │   └── types.ts                      # ParsedClass preview + confidence scoring
    ├── ai/                               # OpenRouter prompts, lenient Zod schemas, quote verifier
    ├── storage/                          # Cloud-ready async persistence layer
    │   ├── types.ts                      # Async StorageRepository interface + rev/updatedAt envelope
    │   ├── localRepo.ts                  # LocalStorage / IndexedDB implementation
    │   ├── backup.ts                     # lapang-backup-YYYY-MM-DD.json validated export/import
    │   ├── sampleData.ts                 # Realistic Malaysian uni sample semester for instant demo
    │   └── index.ts                      # Repository factory (1-line swap for future SupabaseRepo)
    ├── auth/                             # Pluggable AuthAdapter (local default -> future Supabase OAuth)
    ├── calendar/ics.ts                   # RFC 5545 .ics plan exporter
    ├── docs/                             # Client-side PDF & DOCX text extractors
    └── holidays/malaysia.ts              # Malaysian national public holidays
```

---

## 5. Vertical-Slice Build Roadmap

Keep `npm run lint`, `npm run test`, and `npm run build` green at every slice:

1. **Slice 1 — Foundation:** Scaffold Next.js 16 + Tailwind v4 + Vitest, Deep Teal & Slate tokens, PWA manifest, `TimetableData` & `PlanData` Zod schemas, cloud-ready async `StorageRepository` (`localRepo` + backup + sample data), `AuthAdapter` boundary, and responsive `AppShell`.
2. **Slice 2 — Deterministic Scheduler Core:** Build `dates.ts`, `src/lib/schedule/*` (2-phase backward allocator, layout, multi-plan collision-free reshuffle, pull-into-gap), and comprehensive Vitest unit tests.
3. **Slice 3 — Fast Timetable Import & Boundaries (`/timetable`):** Build Tier-1 deterministic `.ics` + Malaysian uni portal HTML/text parser, Tier-2 OpenRouter fallback (`POST /api/timetable/parse`), interactive weekly schedule editor, study boundaries, and Malaysian public holidays.
4. **Slice 4 — AI Brief Reader & Review (`/start` & `/review`):** Build client-side PDF/DOCX extraction, `POST /api/plan` with rubric quote verification, editable review screen with live deterministic gap-fit preview, second-brief merge, and manual fallback.
5. **Slice 5 — Daily & Weekly Execution (`/`, `/week`, `/focus`, `/plans`):** Build the `Now` command deck (Up Next, timeline with dashed *Lapang* gaps + `+ Pull`, 1-tap Reshuffle), `3D/7D` `Week` timegrid, `Focus` timer with rubric quote anchor, and `Plan` detail with `.ics` export + WhatsApp progress summary.
6. **Slice 6 — Settings, Backup, Sample Demo & PWA Polish (`/settings`):** Backup/restore (`lapang-backup-YYYY-MM-DD.json`), instant sample semester loader, installable PWA icons/headers, and `supabase/schema.sql` migration file ready for future cloud sync.
