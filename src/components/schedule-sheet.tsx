"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarOff,
  Check,
  Clock,
  PenLine,
  Play,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { ColorSwatchPicker } from "@/components/color-swatch-picker";
import { useLapang } from "@/components/providers/lapang-provider";
import {
  COURSE_COLORS,
  CourseColorKey,
  CourseColorToken,
  pickCourseColor,
} from "@/lib/courseColors";
import {
  diffDays,
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  getWeekdayIndex,
  WeekdayIndex,
} from "@/lib/dates";
import {
  listPullCandidatesForGap,
  pullNextSessionIntoGap,
} from "@/lib/schedule/move";
import { durationHours, durationMinutes, timeToMinutes } from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA } from "@/lib/schedule/types";
import { useLatchedWhileOpen } from "@/lib/hooks/use-latched-while-open";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export type ScheduleSheetItem =
  | {
      kind: "session";
      planId: string;
      planTitle: string;
      shortLabel: string;
      color: CourseColorToken;
      stepId: string;
      stepTitle: string;
      sessionId: string;
      date: string;
      start: string;
      end: string;
      done: boolean;
      dueDate?: string | null;
      rubricCriterion?: string | null;
      rubricWeight?: number | null;
      rubricQuote?: string | null;
    }
  | {
      kind: "gap";
      date: string;
      start: string;
      end: string;
    }
  | {
      kind: "class";
      classId: string;
      date: string;
      day?: WeekdayIndex;
      name: string;
      start: string;
      end: string;
      venue?: string;
      color?: CourseColorKey;
      startInEditMode?: boolean;
    };

function formatDuration(start: string, end: string): string {
  const mins = durationMinutes(start, end);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/**
 * Unified Vaul Bottom Drawer used identically across Now (/) and Week (/week)
 * whenever the user taps a Study Session, Open Lapang Gap, or Fixed Class block.
 */
export function ScheduleBottomSheet({
  item: openItem,
  onClose,
}: {
  item: ScheduleSheetItem | null;
  onClose: () => void;
}) {
  // Keep showing the last item while the drawer animates closed (see useLatchedWhileOpen).
  const isOpen = Boolean(openItem);
  const item = useLatchedWhileOpen(openItem, isOpen);

  const {
    plans,
    timetableEnv,
    toggleSessionDone,
    pushSessionByOneDay,
    updateFixedClass,
    deleteFixedClass,
    cancelClassForDate,
    updateClassSubjectColor,
    updatePlanColor,
    blockGapAsBusy,
    saveAllPlans,
    saveTimetable,
  } = useLapang();

  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );
  const [overrideColor, setOverrideColor] = useState<CourseColorKey | null>(
    null
  );
  const [busyNoteInput, setBusyNoteInput] = useState("");
  const [editingClass, setEditingClass] = useState(false);
  const [editName, setEditName] = useState("");
  const [editVenue, setEditVenue] = useState("");
  const [editDay, setEditDay] = useState<WeekdayIndex>(0);
  const [editStart, setEditStart] = useState("09:00");
  const [editEnd, setEditEnd] = useState("11:00");
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);

  // Reset when the sheet opens fresh. This covers reopening before the previous
  // close animation finished, when onAnimationEnd may not have fired yet.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setSelectedCandidateId(null);
      setOverrideColor(null);
      setBusyNoteInput("");
      setEditingClass(false);
      setConfirmDeleteClass(false);
    }
  }

  function startClassEdit(cls: Extract<ScheduleSheetItem, { kind: "class" }>) {
    setEditName(cls.name);
    setEditVenue(cls.venue ?? "");
    setEditDay(cls.day ?? getWeekdayIndex(cls.date));
    setEditStart(cls.start);
    setEditEnd(cls.end);
    setConfirmDeleteClass(false);
    setEditingClass(true);
  }

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;
  const today = getTodayMY();
  const now = getNowTimeMY();

  const liveGapCandidates = useMemo(() => {
    if (!item || item.kind !== "gap") return [];
    return listPullCandidatesForGap({
      plans,
      timetable: tt,
      gapDate: item.date,
      gapStart: item.start,
      gapEnd: item.end,
      today,
      now,
    });
  }, [item, plans, tt, today, now]);
  const gapCandidates = useLatchedWhileOpen(liveGapCandidates, isOpen);

  const activeCandidateId =
    selectedCandidateId &&
    gapCandidates.some((c) => c.sessionId === selectedCandidateId)
      ? selectedCandidateId
      : (gapCandidates[0]?.sessionId ?? null);

  async function handleToggleDone() {
    if (!isOpen || !item || item.kind !== "session") return;
    const wasDone = item.done;
    const { planId, stepId, sessionId, stepTitle } = item;
    onClose();
    await toggleSessionDone(planId, stepId, sessionId);
    toast.success(
      wasDone ? `Marked "${stepTitle}" undone` : `"${stepTitle}" marked done`,
      {
        action: {
          label: "Undo",
          onClick: () => {
            void toggleSessionDone(planId, stepId, sessionId);
          },
        },
      }
    );
  }

  async function handlePushOneDay() {
    if (!isOpen || !item || item.kind !== "session") return;
    const prevPlans = plans;
    const { planId, stepId, sessionId, stepTitle } = item;
    onClose();
    const movedTo = await pushSessionByOneDay(planId, stepId, sessionId);
    if (movedTo) {
      toast.success(
        `Moved "${stepTitle}" to ${formatDisplayDate(movedTo)}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void saveAllPlans(prevPlans);
            },
          },
        }
      );
    }
  }

  async function handlePullSelected() {
    if (!isOpen || !item || item.kind !== "gap") return;
    const prevPlans = plans;
    const pulled = pullNextSessionIntoGap({
      plans,
      timetable: tt,
      gapDate: item.date,
      gapStart: item.start,
      gapEnd: item.end,
      today,
      now,
      preferredSessionId: activeCandidateId ?? undefined,
    });
    if (!pulled) {
      toast.info("No eligible future sessions can fit into this gap.");
      return;
    }
    onClose();
    await saveAllPlans(pulled.updatedPlans);
    toast.success(
      `Pulled "${pulled.pulledTitle}" into ${formatDisplayTime(pulled.placedStart)}`,
      {
        action: {
          label: "Undo",
          onClick: () => {
            void saveAllPlans(prevPlans);
          },
        },
      }
    );
  }

  async function handleBlockGapAsBusy() {
    if (!isOpen || !item || item.kind !== "gap") return;
    const prevTt = tt;
    const { date, start, end } = item;
    const note = busyNoteInput.trim() || "Protected rest / busy";
    onClose();
    await blockGapAsBusy(date, start, end, note);
    toast.success(
      `Blocked ${formatDisplayTime(start)} – ${formatDisplayTime(end)} (${note})`,
      {
        action: {
          label: "Undo",
          onClick: () => {
            void saveTimetable(prevTt, { autoReshuffle: false });
          },
        },
      }
    );
  }

  async function handleSaveClassEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!isOpen || !item || item.kind !== "class") return;
    if (!editName.trim()) {
      toast.error("Class name cannot be empty.");
      return;
    }
    if (timeToMinutes(editEnd) <= timeToMinutes(editStart)) {
      toast.error("End time must be after start time.");
      return;
    }
    await updateFixedClass(item.classId, {
      name: editName,
      venue: editVenue,
      day: editDay,
      start: editStart,
      end: editEnd,
    });
    onClose();
    toast.success(`Updated "${editName.trim()}"`);
  }

  async function handleDeleteClass() {
    if (!isOpen || !item || item.kind !== "class") return;
    const prevTt = tt;
    const { classId, name } = item;
    onClose();
    await deleteFixedClass(classId);
    toast.success(`Deleted "${name}"`, {
      action: {
        label: "Undo",
        onClick: () => {
          void saveTimetable(prevTt, { autoReshuffle: false });
        },
      },
    });
  }

  async function handleCancelClassToday() {
    if (!isOpen || !item || item.kind !== "class") return;
    const prevTt = tt;
    const dur = Math.round(durationHours(item.start, item.end) * 10) / 10;
    const { classId, date, name } = item;
    onClose();
    await cancelClassForDate(classId, date);
    const when = date === today ? "today" : `on ${formatDisplayDate(date)}`;
    toast.success(`Cancelled "${name}" ${when} · Freed ${dur}h lapang`, {
      action: {
        label: "Undo",
        onClick: () => {
          void saveTimetable(prevTt, { autoReshuffle: false });
        },
      },
    });
  }

  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onAnimationEnd={(open) => {
        // Reset sheet state only once the close animation has finished, so the
        // content doesn't change size or layout while it slides away.
        if (open) return;
        setSelectedCandidateId(null);
        setOverrideColor(null);
        setBusyNoteInput("");
        setEditingClass(false);
        setConfirmDeleteClass(false);
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-scrim transition-opacity duration-200" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[24px] border-t border-x border-line bg-surface px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] outline-none"
        >
          {/* Swipe Handle */}
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-strong" />

          {item?.kind === "session" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: item.color.bg,
                      color: item.color.ink,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: item.color.dot }}
                    />
                    {item.shortLabel}
                  </span>
                  <span className="rounded-full bg-muted px-2.5 py-1 font-mono text-[10px] font-bold text-ink-secondary uppercase">
                    {item.done ? "DONE" : "SCHEDULED"} ·{" "}
                    {formatDuration(item.start, item.end)}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className="pressable inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-muted text-ink-secondary hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <Drawer.Title className="text-lg leading-snug font-extrabold tracking-[-0.015em] text-ink">
                  {item.stepTitle}
                </Drawer.Title>
                <p className="mt-1 font-mono text-xs font-medium text-ink-secondary">
                  {formatDisplayDate(item.date)} ·{" "}
                  {formatDisplayTime(item.start)} –{" "}
                  {formatDisplayTime(item.end)}
                  {item.dueDate
                    ? ` · Due ${formatDisplayDate(item.dueDate)}`
                    : ""}
                </p>
              </div>

              {(item.rubricCriterion || item.rubricQuote) && (
                <div className="rounded-xl border border-line-strong bg-teal-soft p-3.5 space-y-1">
                  <p className="font-mono text-[10px] font-bold tracking-widest text-teal-dark uppercase">
                    RUBRIC TARGET
                    {item.rubricWeight !== null &&
                    item.rubricWeight !== undefined
                      ? ` · ${item.rubricWeight}%`
                      : ""}
                    {item.rubricCriterion ? ` · ${item.rubricCriterion}` : ""}
                  </p>
                  {item.rubricQuote && (
                    <p className="text-xs leading-relaxed font-medium text-ink">
                      “{item.rubricQuote}”
                    </p>
                  )}
                </div>
              )}

              <Link
                href={`/focus?planId=${encodeURIComponent(item.planId)}&stepId=${encodeURIComponent(item.stepId)}&sessionId=${encodeURIComponent(item.sessionId)}`}
                onClick={onClose}
                className="pressable inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-bold text-on-brand hover:bg-teal-hover"
              >
                <Play className="h-4 w-4 fill-current" />
                Start focus session
              </Link>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleToggleDone}
                  className="pressable inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-line-strong bg-surface px-2 py-2 text-xs font-semibold text-ink hover:bg-muted"
                >
                  <Check className="h-3.5 w-3.5 text-teal-dark" />
                  {item.done ? "Undone" : "Mark done"}
                </button>
                <button
                  type="button"
                  onClick={handlePushOneDay}
                  className="pressable inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-[10px] border border-line bg-surface px-2 py-2 text-xs font-semibold text-ink hover:bg-muted"
                >
                  <ArrowRight className="h-3.5 w-3.5 text-ink-secondary" />
                  Push +1d
                </button>
                <Link
                  href="/plans"
                  onClick={onClose}
                  className="pressable inline-flex min-h-[42px] items-center justify-center rounded-[10px] bg-muted px-2 py-2 text-xs font-semibold text-ink-secondary hover:text-ink"
                >
                  View plan
                </Link>
              </div>

              <div className="border-t border-line pt-3">
                <ColorSwatchPicker
                  label="Subject color"
                  value={overrideColor ?? item.color.key}
                  onChange={async (nextColor) => {
                    setOverrideColor(nextColor);
                    await updatePlanColor(item.planId, nextColor);
                    toast.success(
                      `Updated color to ${COURSE_COLORS[nextColor].label}`
                    );
                  }}
                />
              </div>
            </div>
          )}

          {item?.kind === "gap" && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-bold tracking-widest text-teal-dark uppercase">
                    OPEN LAPANG GAP · {formatDisplayDate(item.date)}
                  </p>
                  <Drawer.Title className="mt-0.5 text-lg font-extrabold tracking-[-0.015em] text-ink">
                    {formatDisplayTime(item.start)} –{" "}
                    {formatDisplayTime(item.end)} (
                    {formatDuration(item.start, item.end)})
                  </Drawer.Title>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Pull a future task forward into this slot, or keep it free.
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className="pressable inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-muted text-ink-secondary hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {gapCandidates.length === 0 ? (
                <div className="rounded-xl border border-line bg-canvas p-4 text-center">
                  <p className="text-xs font-bold text-ink">
                    No future tasks need to be pulled right now
                  </p>
                  <p className="mt-1 text-[11px] text-ink-subtle">
                    Either your daily study cap is full or all upcoming work is
                    already done. Enjoy the lapang time!
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {gapCandidates.slice(0, 3).map((cand, idx) => {
                    const isSelected = cand.sessionId === activeCandidateId;
                    const col = COURSE_COLORS[cand.planColor];
                    const daysEarlier = Math.max(
                      0,
                      diffDays(item.date, cand.date)
                    );
                    return (
                      <button
                        key={cand.sessionId}
                        type="button"
                        onClick={() => setSelectedCandidateId(cand.sessionId)}
                        className={`pressable flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border p-3.5 text-left ${
                          isSelected
                            ? "border-[1.5px] border-teal bg-teal-soft"
                            : "border-line bg-surface hover:bg-canvas"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: isSelected ? "var(--bg-surface)" : col.bg,
                              color: col.ink,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: col.dot }}
                            />
                            {cand.planLabel}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-teal-dark uppercase">
                            {idx === 0 ? "BEST FIT · " : ""}
                            {Math.round((cand.fitMin / 60) * 10) / 10}h
                          </span>
                        </div>
                        <p className="text-[13px] font-bold text-ink">
                          {cand.stepTitle}
                        </p>
                        <p className="font-mono text-[11px] text-ink-secondary">
                          From {formatDisplayDate(cand.date)}{" "}
                          {formatDisplayTime(cand.start)}
                          {daysEarlier > 0
                            ? ` · Finishes ${daysEarlier}d earlier`
                            : ""}
                        </p>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handlePullSelected}
                    className="pressable inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-bold text-on-brand hover:bg-teal-hover"
                  >
                    <Sparkles className="h-4 w-4" />
                    Pull into {formatDisplayTime(item.start)} gap
                  </button>
                </div>
              )}

              <div className="space-y-2 border-t border-line pt-3">
                <input
                  type="text"
                  maxLength={120}
                  value={busyNoteInput}
                  onChange={(e) => setBusyNoteInput(e.target.value)}
                  placeholder="Optional note (e.g. Club meeting, Dinner, Rest)"
                  className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-teal focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleBlockGapAsBusy}
                  className="pressable inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold text-ink-secondary hover:bg-muted"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Block this slot as busy / rest
                </button>
              </div>
            </div>
          )}

          {item?.kind === "class" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-class-bg px-2.5 py-1 font-mono text-[10px] font-bold text-class-ink uppercase">
                  FIXED CLASS · {formatDisplayDate(item.date)}
                </span>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className="pressable inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-muted text-ink-secondary hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <Drawer.Title className="text-lg font-extrabold tracking-[-0.015em] text-ink">
                  {item.name}
                </Drawer.Title>
                <p className="mt-1 font-mono text-xs text-ink-secondary">
                  {formatDisplayTime(item.start)} –{" "}
                  {formatDisplayTime(item.end)}
                  {item.venue ? ` · ${item.venue}` : ""}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-canvas p-3.5">
                <ColorSwatchPicker
                  label="Subject color (applies to all slots of this course)"
                  value={overrideColor ?? item.color ?? pickCourseColor(item.name)}
                  onChange={async (nextColor) => {
                    setOverrideColor(nextColor);
                    await updateClassSubjectColor(item.name, nextColor);
                    toast.success(
                      `Updated subject color to ${COURSE_COLORS[nextColor].label}`
                    );
                  }}
                />
              </div>

              {editingClass ? (
                <form onSubmit={handleSaveClassEdits} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Class name"
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs font-semibold text-ink focus:border-teal focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editVenue}
                    onChange={(e) => setEditVenue(e.target.value)}
                    placeholder="Venue (optional)"
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-3 text-xs text-ink focus:border-teal focus:outline-none"
                  />
                  <select
                    aria-label="Day"
                    value={editDay}
                    onChange={(e) =>
                      setEditDay(Number(e.target.value) as WeekdayIndex)
                    }
                    className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-2.5 text-xs font-semibold text-ink"
                  >
                    {DAY_LABELS.map((lbl, idx) => (
                      <option key={lbl} value={idx}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-w-0 space-y-1">
                      <span className="block text-[11px] font-semibold text-ink-secondary">
                        Start
                      </span>
                      <input
                        type="time"
                        step={900}
                        value={editStart}
                        onChange={(e) => setEditStart(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-2 font-mono text-xs text-ink"
                      />
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-[11px] font-semibold text-ink-secondary">
                        End
                      </span>
                      <input
                        type="time"
                        step={900}
                        value={editEnd}
                        onChange={(e) => setEditEnd(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-line bg-canvas px-2 font-mono text-xs text-ink"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="pressable min-h-[42px] flex-1 cursor-pointer rounded-xl bg-teal px-4 text-xs font-bold text-on-brand hover:bg-teal-hover"
                    >
                      Save changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingClass(false)}
                      className="pressable min-h-[42px] cursor-pointer rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCancelClassToday}
                    className="pressable inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-teal bg-teal-soft px-4 py-3 text-xs font-bold text-teal-dark hover:bg-teal hover:text-on-brand"
                  >
                    <CalendarOff className="h-4 w-4" />
                    {item.date === today
                      ? "Class cancelled today"
                      : `Cancel on ${formatDisplayDate(item.date)}`}{" "}
                    → Free{" "}
                    {Math.round(durationHours(item.start, item.end) * 10) / 10}h
                    lapang
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => startClassEdit(item)}
                      className="pressable inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-muted"
                    >
                      <PenLine className="h-3.5 w-3.5 text-teal-dark" />
                      Edit class
                    </button>

                    {!confirmDeleteClass ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteClass(true)}
                        className="pressable inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs font-bold text-danger-ink"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete class
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDeleteClass}
                        className="pressable inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-danger px-3 py-2 text-xs font-bold text-on-brand"
                      >
                        Confirm delete
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
