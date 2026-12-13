"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  FileUp,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ColorSwatchPicker } from "@/components/color-swatch-picker";
import { useLapang } from "@/components/providers/lapang-provider";
import {
  ScheduleBottomSheet,
  ScheduleSheetItem,
} from "@/components/schedule-sheet";
import { SlidingSegmented } from "@/components/sliding-segmented";
import {
  COURSE_COLORS,
  CourseColorKey,
  extractCourseCode,
  pickCourseColor,
} from "@/lib/courseColors";
import {
  addDays,
  formatDisplayDate,
  getTodayMY,
  WeekdayIndex,
} from "@/lib/dates";
import { extractDocxTextClient, extractPdfTextClient } from "@/lib/docs/extract";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { durationHours, timeToMinutes } from "@/lib/schedule/time";
import {
  BusyBlock,
  ClassBlock,
  DEFAULT_TIMETABLE_DATA,
  TimetableData,
} from "@/lib/schedule/types";
import { parseTimetableIcs } from "@/lib/timetable/parseIcs";
import {
  parseTimetablePortalInput,
  SAMPLE_PORTAL_PASTE,
} from "@/lib/timetable/parseText";
import {
  ParsedTimetableClass,
  TimetableParseResult,
} from "@/lib/timetable/types";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const GRID_HOURS = [8, 10, 12, 14, 16, 18, 20] as const;

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        const maxDim = 1280;
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * ratio);
        canvas.height = Math.round(img.height * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function TimetablePage() {
  const { timetableEnv, saveTimetable, updateClassSubjectColor, isReady } =
    useLapang();
  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;

  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sheetItem, setSheetItem] = useState<ScheduleSheetItem | null>(null);
  const [pasteInput, setPasteInput] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [preview, setPreview] = useState<TimetableParseResult | null>(null);

  // Manual class quick-add state
  const [showAddClass, setShowAddClass] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassDay, setNewClassDay] = useState<WeekdayIndex>(0);
  const [newClassStart, setNewClassStart] = useState("09:00");
  const [newClassEnd, setNewClassEnd] = useState("11:00");
  const [newClassVenue, setNewClassVenue] = useState("");

  // Busy block quick-add state
  const [busyDate, setBusyDate] = useState(getTodayMY());
  const [busyAllDay, setBusyAllDay] = useState(false);
  const [busyStart, setBusyStart] = useState("14:00");
  const [busyEnd, setBusyEnd] = useState("17:00");
  const [busyNote, setBusyNote] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Compute weekly open Lapang hours across next 7 days
  const weeklyLapangHours = useMemo(() => {
    const today = getTodayMY();
    const previewTt: TimetableData = preview
      ? { ...tt, classes: preview.classes }
      : tt;
    let totalMin = 0;
    for (let i = 0; i < 7; i++) {
      const blocks = computeDayFreeBlocks({
        date: addDays(today, i),
        timetable: previewTt,
        today,
        now: "08:00",
      });
      totalMin += blocks.reduce((acc, b) => acc + b.durationMin, 0);
    }
    return Math.round((totalMin / 60) * 10) / 10;
  }, [tt, preview]);

  async function runPortalOrAiParse(plainText: string, htmlText?: string) {
    const trimmed = plainText.trim();
    if (!trimmed && !htmlText) {
      toast.error("Paste your timetable table or upload a file first.");
      return;
    }

    // Tier 1: Free, instant deterministic parser
    const tier1 = parseTimetablePortalInput({ plainText: trimmed, htmlText });
    if (tier1.classes.length > 0) {
      setPreview(tier1);
      toast.success(
        `Extracted ${tier1.classes.length} class slot(s) instantly`
      );
      return;
    }

    // Tier 2: Automatic fallback to server-side OpenRouter AI parser
    setIsParsing(true);
    try {
      const res = await fetch("/api/timetable/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error ??
            "Could not detect classes automatically. Try formatting as 'CSC302 | Mon | 09:00 - 11:00'."
        );
      }
      setPreview(data as TimetableParseResult);
      toast.success(`AI extracted ${data.classes?.length ?? 0} class slot(s)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Parse failed");
    } finally {
      setIsParsing(false);
    }
  }

  async function handlePasteEvent(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const html = e.clipboardData.getData("text/html");
    const plain = e.clipboardData.getData("text/plain");
    if (html && /<table/i.test(html)) {
      e.preventDefault();
      setPasteInput(plain || "HTML table pasted from university portal");
      await runPortalOrAiParse(plain, html);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const lower = file.name.toLowerCase();
    setIsParsing(true);
    try {
      if (lower.endsWith(".ics")) {
        const raw = await file.text();
        const res = parseTimetableIcs(raw);
        setPreview(res);
        toast.success(`Parsed ${res.classes.length} recurring class(es) from .ics`);
      } else if (lower.endsWith(".pdf")) {
        const extracted = await extractPdfTextClient(file);
        if (extracted.looksScanned) {
          toast.error(
            "This PDF looks scanned. Upload a screenshot image (.png / .jpg) instead."
          );
          return;
        }
        setPasteInput(extracted.text);
        await runPortalOrAiParse(extracted.text);
      } else if (lower.endsWith(".docx")) {
        const extracted = await extractDocxTextClient(file);
        setPasteInput(extracted.text);
        await runPortalOrAiParse(extracted.text);
      } else if (file.type.startsWith("image/")) {
        const imageDataUrl = await compressImageToDataUrl(file);
        const res = await fetch("/api/timetable/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "Screenshot AI parse failed.");
        }
        setPreview(data as TimetableParseResult);
        toast.success(
          `Extracted ${data.classes?.length ?? 0} class(es) from screenshot`
        );
      } else {
        toast.error("Supported files: .ics, .pdf, .docx, .png, .jpg");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "File import failed");
    } finally {
      setIsParsing(false);
    }
  }

  async function confirmPreviewClasses(mode: "replace" | "merge") {
    if (!preview) return;
    const incoming: ClassBlock[] = preview.classes.map((c, i) => ({
      id: `cls_${Date.now().toString(36)}_${i}`,
      name: c.name,
      day: c.day,
      start: c.start,
      end: c.end,
      venue: c.venue,
      color: c.color,
    }));

    const nextClasses =
      mode === "replace" ? incoming : [...tt.classes, ...incoming];

    await saveTimetable({ ...tt, classes: nextClasses });
    setPreview(null);
    setPasteInput("");
    toast.success(`Saved ${incoming.length} classes & recalculated gaps`);
  }

  async function handleAddManualClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) {
      toast.error("Enter a course code or class name.");
      return;
    }
    if (timeToMinutes(newClassEnd) <= timeToMinutes(newClassStart)) {
      toast.error("End time must be after start time.");
      return;
    }
    const cls: ClassBlock = {
      id: `cls_${Date.now().toString(36)}`,
      name: newClassName.trim(),
      day: newClassDay,
      start: newClassStart,
      end: newClassEnd,
      venue: newClassVenue.trim() || undefined,
      color: pickCourseColor(newClassName),
    };
    await saveTimetable({ ...tt, classes: [...tt.classes, cls] });
    setNewClassName("");
    setNewClassVenue("");
    setShowAddClass(false);
    toast.success("Added class block");
  }

  async function handleDeleteClass(id: string) {
    await saveTimetable({
      ...tt,
      classes: tt.classes.filter((c) => c.id !== id),
    });
    toast.success("Removed class");
  }

  async function updateBoundary<K extends keyof TimetableData>(
    key: K,
    val: TimetableData[K]
  ) {
    await saveTimetable({ ...tt, [key]: val });
  }

  async function handleAddBusyBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!busyAllDay && timeToMinutes(busyEnd) <= timeToMinutes(busyStart)) {
      toast.error("End time must be after start time.");
      return;
    }
    const block: BusyBlock = {
      id: `busy_${Date.now().toString(36)}`,
      date: busyDate,
      start: busyAllDay ? null : busyStart,
      end: busyAllDay ? null : busyEnd,
      note: busyNote.trim() || (busyAllDay ? "Day off" : "Busy block"),
    };
    await saveTimetable({ ...tt, busy: [...tt.busy, block] });
    setBusyNote("");
    toast.success("Added busy block & reshuffled plans");
  }

  // Unique subjects in timetable for quick color customization
  const uniqueSubjects = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; color: CourseColorKey; count: number }
    >();
    for (const cls of tt.classes) {
      const code = extractCourseCode(cls.name);
      const existing = map.get(code);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(code, {
          code,
          name: cls.name,
          color: cls.color ?? pickCourseColor(cls.name),
          count: 1,
        });
      }
    }
    return [...map.values()];
  }, [tt.classes]);

  if (!isReady) {
    return <div className="h-64 rounded-2xl border border-line bg-surface" />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
          TIMETABLE SETUP
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
          Anchor your classes
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
          Import once from your university portal so Lapang only schedules inside
          real free time.
        </p>
      </div>

      {/* Unified Fast Import Card */}
      <section className="rounded-2xl border-[1.5px] border-teal bg-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold tracking-widest text-teal-dark uppercase">
            FAST IMPORT (PORTAL · .ICS · PDF · SCREENSHOT)
          </span>
          <span className="rounded-full bg-teal-soft px-2.5 py-0.5 font-mono text-[11px] font-bold text-teal-dark">
            {weeklyLapangHours}h lapang/wk
          </span>
        </div>

        <textarea
          rows={3}
          value={pasteInput}
          onChange={(e) => setPasteInput(e.target.value)}
          onPaste={handlePasteEvent}
          placeholder="Ctrl+A, Ctrl+C on your uni timetable portal, then paste here (e.g. CSC302 | Mon | 09:00 - 11:00 | DK2)..."
          className="w-full rounded-xl border border-line bg-canvas p-3 text-xs text-ink placeholder:text-ink-subtle focus:border-teal focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isParsing}
            onClick={() => runPortalOrAiParse(pasteInput)}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-[10px] bg-teal px-4 py-2 text-xs font-bold text-on-brand transition-colors hover:bg-teal-hover disabled:opacity-50"
          >
            {isParsing ? "Extracting..." : "Extract classes"}
          </button>

          <button
            type="button"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-muted"
          >
            <FileUp className="h-3.5 w-3.5 text-teal-dark" />
            Upload .ics / PDF / Screenshot
          </button>

          <button
            type="button"
            onClick={() => {
              setPasteInput(SAMPLE_PORTAL_PASTE);
              const parsed = parseTimetablePortalInput({
                plainText: SAMPLE_PORTAL_PASTE,
              });
              setPreview(parsed);
            }}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-teal-soft px-3 py-2 text-xs font-bold text-teal-dark"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Sample paste
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".ics,.pdf,.docx,image/png,image/jpeg,image/webp"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {/* 5-Second Import Preview & Confirm */}
        {preview && (
          <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">
                Preview: {preview.classes.length} class slot(s) found (
                {preview.source === "ics"
                  ? ".ics calendar"
                  : preview.source === "ai"
                    ? "AI vision/text"
                    : "instant parser"}
                )
              </p>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="cursor-pointer text-xs font-semibold text-ink-subtle hover:text-ink"
              >
                Dismiss
              </button>
            </div>

            {preview.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg border border-urgent-border bg-urgent-bg px-3 py-2 text-xs text-urgent-ink"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgent" />
                <span>{w}</span>
              </div>
            ))}

            <ul className="max-h-56 space-y-1.5 overflow-y-auto">
              {preview.classes.map((cls: ParsedTimetableClass) => {
                const col = COURSE_COLORS[cls.color];
                return (
                  <li
                    key={cls.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                      cls.confidence === "review"
                        ? "border-urgent-border bg-urgent-bg"
                        : "border-line bg-surface"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: col.dot }}
                        />
                        <span className="truncate text-xs font-bold text-ink">
                          {cls.name}
                        </span>
                      </div>
                      {cls.venue && (
                        <p className="truncate text-[11px] text-ink-subtle">
                          {cls.venue}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-ink-secondary">
                      {DAY_LABELS[cls.day]} {cls.start}–{cls.end}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => confirmPreviewClasses("replace")}
                className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-teal px-3.5 py-2 text-xs font-bold text-on-brand"
              >
                <Check className="h-3.5 w-3.5" />
                Replace timetable ({preview.classes.length})
              </button>
              {tt.classes.length > 0 && (
                <button
                  type="button"
                  onClick={() => confirmPreviewClasses("merge")}
                  className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink"
                >
                  Merge with existing
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Weekly Classes Section (Grid | List) */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
              FIXED WEEKLY CLASSES ({tt.classes.length})
            </h2>
            <p className="text-xs text-ink-subtle">
              Tap + Add class or switch between Grid and List
            </p>
          </div>

          <div className="flex items-center gap-2">
            <SlidingSegmented
              size="sm"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: "grid", label: "Grid" },
                { value: "list", label: "List" },
              ]}
            />

            <button
              type="button"
              onClick={() => setShowAddClass((v) => !v)}
              className="pressable inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-[10px] bg-teal-soft px-3 py-1.5 text-xs font-bold text-teal-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Add class
            </button>
          </div>
        </div>

        {/* Inline Manual Class Form */}
        {showAddClass && (
          <form
            onSubmit={handleAddManualClass}
            className="rounded-xl border border-line bg-canvas p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Course (e.g. CSC302 Software Eng)"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                className="min-h-[40px] rounded-lg border border-line bg-surface px-3 text-xs text-ink"
              />
              <input
                type="text"
                placeholder="Venue (optional, e.g. DK2)"
                value={newClassVenue}
                onChange={(e) => setNewClassVenue(e.target.value)}
                className="min-h-[40px] rounded-lg border border-line bg-surface px-3 text-xs text-ink"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={newClassDay}
                onChange={(e) =>
                  setNewClassDay(Number(e.target.value) as WeekdayIndex)
                }
                className="min-h-[40px] rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink"
              >
                {DAY_LABELS.map((lbl, idx) => (
                  <option key={lbl} value={idx}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="time"
                step={900}
                value={newClassStart}
                onChange={(e) => setNewClassStart(e.target.value)}
                className="min-h-[40px] rounded-lg border border-line bg-surface px-2.5 font-mono text-xs text-ink"
              />
              <input
                type="time"
                step={900}
                value={newClassEnd}
                onChange={(e) => setNewClassEnd(e.target.value)}
                className="min-h-[40px] rounded-lg border border-line bg-surface px-2.5 font-mono text-xs text-ink"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddClass(false)}
                className="min-h-[38px] cursor-pointer rounded-lg px-3 text-xs font-semibold text-ink-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] cursor-pointer rounded-lg bg-teal px-4 text-xs font-bold text-on-brand"
              >
                Save class
              </button>
            </div>
          </form>
        )}

        {viewMode === "grid" ? (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {/* Header Row */}
            <div className="grid grid-cols-[44px_repeat(7,minmax(0,1fr))] border-b border-line bg-canvas">
              <div className="py-2" />
              {DAY_LABELS.map((d, idx) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setNewClassDay(idx as WeekdayIndex);
                    setShowAddClass(true);
                  }}
                  className="cursor-pointer border-l border-line py-2 text-center font-mono text-[10px] font-bold text-ink-secondary hover:bg-teal-soft hover:text-teal-dark"
                >
                  {d}
                </button>
              ))}
            </div>

            {/* Time Grid Body (08:00..22:00 = 14 hours * 26px = 364px) */}
            <div className="relative grid h-[364px] grid-cols-[44px_repeat(7,minmax(0,1fr))]">
              {/* Hour labels */}
              <div className="relative bg-canvas/60">
                {GRID_HOURS.map((hr) => (
                  <span
                    key={hr}
                    style={{ top: `${(hr - 8) * 26}px` }}
                    className="absolute right-1.5 font-mono text-[9px] text-ink-subtle"
                  >
                    {String(hr).padStart(2, "0")}:00
                  </span>
                ))}
              </div>

              {/* 7 Day Columns */}
              {DAY_LABELS.map((dayLbl, dayIdx) => {
                const dayClasses = tt.classes.filter((c) => c.day === dayIdx);
                return (
                  <div
                    key={dayLbl}
                    onClick={() => {
                      setNewClassDay(dayIdx as WeekdayIndex);
                      setShowAddClass(true);
                    }}
                    className="relative cursor-pointer border-l border-line/70 hover:bg-canvas/50"
                  >
                    {GRID_HOURS.map((hr) => (
                      <div
                        key={hr}
                        style={{ top: `${(hr - 8) * 26}px` }}
                        className="pointer-events-none absolute inset-x-0 border-t border-muted"
                      />
                    ))}

                    {dayClasses.map((cls) => {
                      const startHr = Math.max(
                        8,
                        timeToMinutes(cls.start) / 60
                      );
                      const durHr = Math.max(
                        0.75,
                        durationHours(cls.start, cls.end)
                      );
                      const topPx = (startHr - 8) * 26 + 1;
                      const heightPx = Math.min(362 - topPx, durHr * 26 - 2);
                      const col =
                        COURSE_COLORS[cls.color ?? pickCourseColor(cls.name)];
                      return (
                        <div
                          key={cls.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSheetItem({
                              kind: "class",
                              classId: cls.id,
                              date: getTodayMY(),
                              day: cls.day,
                              name: cls.name,
                              start: cls.start,
                              end: cls.end,
                              venue: cls.venue,
                              color: cls.color,
                            });
                          }}
                          title={`${cls.name} (${cls.start}–${cls.end}) · Tap to edit or recolor`}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            backgroundColor: col.bg,
                            borderColor: col.dot,
                            color: col.ink,
                          }}
                          className="pressable absolute inset-x-0.5 cursor-pointer overflow-hidden rounded-md border p-1 leading-tight"
                        >
                          <p className="truncate text-[9px] font-bold">
                            {cls.name}
                          </p>
                          {heightPx >= 34 && (
                            <p className="truncate font-mono text-[8px] opacity-80">
                              {cls.start}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : tt.classes.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            No weekly classes yet. Paste from your uni portal above or tap + Add
            class.
          </p>
        ) : (
          <ul className="space-y-2">
            {[...tt.classes]
              .sort((a, b) =>
                a.day === b.day
                  ? a.start.localeCompare(b.start)
                  : a.day - b.day
              )
              .map((cls) => (
                <li
                  key={cls.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-class-border bg-class-bg px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink">
                      {cls.name}
                    </p>
                    <p className="font-mono text-[11px] text-class-ink">
                      {DAY_LABELS[cls.day]} {cls.start}–{cls.end}
                      {cls.venue ? ` · ${cls.venue}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${cls.name}`}
                    onClick={() => handleDeleteClass(cls.id)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-secondary hover:bg-surface hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* Subject Colors Customizer Card */}
      {uniqueSubjects.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
          <div>
            <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
              SUBJECT COLORS ({uniqueSubjects.length})
            </h2>
            <p className="text-xs text-ink-subtle">
              Pick a color per course — applies across Now, Week, and Timetable
            </p>
          </div>

          <div className="space-y-3">
            {uniqueSubjects.map((sub) => {
              const col = COURSE_COLORS[sub.color];
              return (
                <div
                  key={sub.code}
                  className="rounded-xl border border-line bg-canvas p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: col.dot }}
                      />
                      <span className="truncate">{sub.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-ink-subtle">
                      {sub.count} slot{sub.count > 1 ? "s" : ""}
                    </span>
                  </div>
                  <ColorSwatchPicker
                    value={sub.color}
                    onChange={async (nextColor) => {
                      await updateClassSubjectColor(sub.name, nextColor);
                      toast.success(
                        `${sub.code} set to ${COURSE_COLORS[nextColor].label}`
                      );
                    }}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Study Boundaries Card */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-4">
        <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
          STUDY BOUNDARIES
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Study window</span>
          <div className="flex items-center gap-1.5">
            <input
              type="time"
              step={900}
              value={tt.studyWindow.start}
              onChange={(e) =>
                updateBoundary("studyWindow", {
                  ...tt.studyWindow,
                  start: e.target.value,
                })
              }
              className="min-h-[38px] rounded-lg border border-line bg-canvas px-2.5 font-mono text-xs font-semibold text-ink"
            />
            <span className="text-xs text-ink-subtle">–</span>
            <input
              type="time"
              step={900}
              value={tt.studyWindow.end}
              onChange={(e) =>
                updateBoundary("studyWindow", {
                  ...tt.studyWindow,
                  end: e.target.value,
                })
              }
              className="min-h-[38px] rounded-lg border border-line bg-canvas px-2.5 font-mono text-xs font-semibold text-ink"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Daily max cap</span>
          <div className="inline-flex rounded-[10px] bg-muted p-0.5">
            {[2, 3, 4, 6].map((hrs) => (
              <button
                key={hrs}
                type="button"
                onClick={() => updateBoundary("maxHoursPerDay", hrs)}
                className={`min-h-[34px] cursor-pointer rounded-[8px] px-3 font-mono text-xs font-bold ${
                  tt.maxHoursPerDay === hrs
                    ? "bg-surface text-ink"
                    : "text-ink-secondary"
                }`}
              >
                {hrs}h
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">
            Break between sessions
          </span>
          <div className="inline-flex rounded-[10px] bg-muted p-0.5">
            {([0, 10, 15, 30] as const).map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => updateBoundary("breakMinutes", mins)}
                className={`min-h-[34px] cursor-pointer rounded-[8px] px-2.5 font-mono text-xs font-bold ${
                  tt.breakMinutes === mins
                    ? "bg-surface text-ink"
                    : "text-ink-secondary"
                }`}
              >
                {mins}m
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Preferred time</span>
          <div className="inline-flex rounded-[10px] bg-muted p-0.5">
            {(
              [
                [null, "Any"],
                ["morning", "AM"],
                ["afternoon", "PM"],
                ["evening", "Night"],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={lbl}
                type="button"
                onClick={() => updateBoundary("preferredTime", val)}
                className={`min-h-[34px] cursor-pointer rounded-[8px] px-2.5 text-xs font-bold ${
                  tt.preferredTime === val
                    ? "bg-surface text-ink"
                    : "text-ink-secondary"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div>
            <p className="text-xs font-semibold text-ink">
              Malaysian public holidays
            </p>
            <p className="text-[11px] text-ink-subtle">
              Keep national holidays free automatically
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={tt.skipMalaysianHolidays}
            onClick={() =>
              updateBoundary(
                "skipMalaysianHolidays",
                !tt.skipMalaysianHolidays
              )
            }
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
              tt.skipMalaysianHolidays ? "bg-teal" : "bg-line-strong"
            }`}
          >
            <span
              className={`block h-4.5 w-4.5 rounded-full bg-surface transition-transform ${
                tt.skipMalaysianHolidays ? "translate-x-5.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      {/* One-Off Busy Blocks & Days Off */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <CalendarPlus className="h-4 w-4 text-teal-dark" />
          <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
            BUSY BLOCKS &amp; DAYS OFF ({tt.busy.length})
          </h2>
        </div>

        <form onSubmit={handleAddBusyBlock} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="date"
              value={busyDate}
              onChange={(e) => setBusyDate(e.target.value)}
              className="min-h-[40px] rounded-lg border border-line bg-canvas px-3 font-mono text-xs text-ink"
            />
            <input
              type="text"
              placeholder="Reason (e.g. Club event / Balik kampung)"
              value={busyNote}
              onChange={(e) => setBusyNote(e.target.value)}
              className="min-h-[40px] rounded-lg border border-line bg-canvas px-3 text-xs text-ink"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={busyAllDay}
                onChange={(e) => setBusyAllDay(e.target.checked)}
                className="h-4 w-4 accent-teal"
              />
              All day off
            </label>

            {!busyAllDay && (
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  step={900}
                  value={busyStart}
                  onChange={(e) => setBusyStart(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-line bg-canvas px-2 font-mono text-xs text-ink"
                />
                <span className="text-xs text-ink-subtle">–</span>
                <input
                  type="time"
                  step={900}
                  value={busyEnd}
                  onChange={(e) => setBusyEnd(e.target.value)}
                  className="min-h-[36px] rounded-lg border border-line bg-canvas px-2 font-mono text-xs text-ink"
                />
              </div>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-[10px] bg-teal-soft px-3.5 py-1.5 text-xs font-bold text-teal-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Block time
            </button>
          </div>
        </form>

        {tt.busy.length > 0 && (
          <ul className="space-y-1.5 pt-1">
            {tt.busy.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between rounded-lg border border-line bg-canvas px-3 py-2"
              >
                <div>
                  <p className="text-xs font-semibold text-ink">{b.note}</p>
                  <p className="font-mono text-[11px] text-ink-subtle">
                    {formatDisplayDate(b.date)} ·{" "}
                    {b.start && b.end ? `${b.start}–${b.end}` : "All day"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateBoundary(
                      "busy",
                      tt.busy.filter((x) => x.id !== b.id)
                    )
                  }
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="flex items-center gap-1.5 text-[11px] text-ink-subtle">
        <ImageIcon className="h-3.5 w-3.5 text-teal-dark" />
        Timetable pastes, PDFs, and screenshots are parsed transiently and never
        stored on the server.
      </p>

      <ScheduleBottomSheet item={sheetItem} onClose={() => setSheetItem(null)} />
    </div>
  );
}
