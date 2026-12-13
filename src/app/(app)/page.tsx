"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import {
  ScheduleBottomSheet,
  ScheduleSheetItem,
} from "@/components/schedule-sheet";
import {
  EditModeBanner,
  EditScheduleButton,
  scheduleBlockStateClass,
  useScheduleEditMode,
} from "@/components/schedule/edit-mode";
import { SlidingSegmented } from "@/components/sliding-segmented";
import { CheckinSheet } from "@/components/ux/checkin-sheet";
import { FirstRunTour } from "@/components/ux/first-run-tour";
import { QuickPickSheet } from "@/components/ux/quick-pick-sheet";
import {
  COURSE_COLORS,
  CourseColorKey,
  pickCourseColor,
} from "@/lib/courseColors";
import {
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  getWeekdayIndex,
} from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import {
  durationHours,
  durationMinutes,
  minutesToTime,
  timeToMinutes,
} from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA } from "@/lib/schedule/types";

const PX_PER_HOUR = 48;
const TOP_PAD = 16;

function formatDurationLabel(start: string, end: string): string {
  const mins = durationMinutes(start, end);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export default function NowPage() {
  const {
    timetableEnv,
    plans,
    isReady,
    toggleSessionDone,
    moveStudySession,
    moveFixedClass,
    restoreCancelledClassesForDate,
    reshufflePlans,
    saveAllPlans,
    loadSampleSemester,
  } = useLapang();

  const [today, setToday] = useState(() => getTodayMY());
  const [now, setNow] = useState(() => getNowTimeMY());
  const [scheduleMode, setScheduleMode] = useState<"timeline" | "list">(
    "timeline"
  );
  const [sheetItem, setSheetItem] = useState<ScheduleSheetItem | null>(null);
  const [quickPickOpen, setQuickPickOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const { isEditing, toggleEditing } = useScheduleEditMode();
  const [dragState, setDragState] = useState<{
    kind: "class" | "session";
    id: string;
    pointerId: number;
    startClientY: number;
    origStartMin: number;
    origEndMin: number;
    deltaMin: number;
    moved: boolean;
    label: string;
    planId?: string;
    stepId?: string;
    sessionId?: string;
  } | null>(null);

  // Leaving edit mode (Done or Esc) mid-drag cancels the drag. Adjusting
  // state during render (not in an effect) per React's recommended pattern.
  const [prevIsEditing, setPrevIsEditing] = useState(isEditing);
  if (prevIsEditing !== isEditing) {
    setPrevIsEditing(isEditing);
    if (!isEditing) setDragState(null);
  }

  useEffect(() => {
    const id = window.setInterval(() => {
      setToday(getTodayMY());
      setNow(getNowTimeMY());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Deep link from gap-alert notifications: /?quickPick=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("quickPick") !== "1") return;
    window.history.replaceState(null, "", "/");
    const id = window.setTimeout(() => setQuickPickOpen(true), 300);
    return () => window.clearTimeout(id);
  }, []);

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;
  const weekday = getWeekdayIndex(today);

  const allFlattenedSessions = useMemo(
    () =>
      plans.flatMap((plan) => {
        const colorKey = plan.data.color ?? "teal";
        const token = COURSE_COLORS[colorKey];
        const label = plan.data.shortLabel ?? plan.title;
        const dueDate = plan.data.deliverables[0]?.due_date ?? null;
        return plan.data.steps.flatMap((step) => {
          const rubric = plan.data.rubric.find(
            (r) =>
              step.linked_criterion &&
              r.criterion.toLowerCase() === step.linked_criterion.toLowerCase()
          );

          return step.sessions.map((session) => ({
            planId: plan.id,
            planTitle: plan.title,
            shortLabel: label,
            color: token,
            dueDate,
            stepId: step.id,
            stepTitle: step.title,
            linkedCriterion: step.linked_criterion,
            rubricWeight: rubric?.weight_percent ?? null,
            rubricQuote: rubric?.source_quote ?? null,
            session,
          }));
        });
      }),
    [plans]
  );

  const todaysSessions = useMemo(
    () => allFlattenedSessions.filter((s) => s.session.date === today),
    [allFlattenedSessions, today]
  );

  const cancelledTodayCount = useMemo(
    () =>
      (tt.cancelledClasses ?? []).filter((c) => c.date === today).length,
    [tt.cancelledClasses, today]
  );

  const todaysClasses = useMemo(() => {
    const cancelledToday = new Set(
      (tt.cancelledClasses ?? [])
        .filter((c) => c.date === today)
        .map((c) => c.classId)
    );
    return tt.classes.filter(
      (c) => c.day === weekday && !cancelledToday.has(c.id)
    );
  }, [tt.classes, tt.cancelledClasses, weekday, today]);

  const reservedSlots = useMemo(
    () => collectReservedSlotsFromPlans(plans),
    [plans]
  );

  const todaysFreeGaps = useMemo(
    () =>
      computeDayFreeBlocks({
        date: today,
        timetable: tt,
        today,
        now,
        reserved: reservedSlots,
        minBlockMinutes: 45,
      }),
    [today, tt, now, reservedSlots]
  );

  const { startHour, endHour } = useMemo(() => {
    let minHr = Math.floor(timeToMinutes(tt.studyWindow.start) / 60);
    let maxHr = Math.ceil(timeToMinutes(tt.studyWindow.end) / 60);
    for (const c of todaysClasses) {
      minHr = Math.min(minHr, Math.floor(timeToMinutes(c.start) / 60));
      maxHr = Math.max(maxHr, Math.ceil(timeToMinutes(c.end) / 60));
    }
    for (const s of todaysSessions) {
      minHr = Math.min(minHr, Math.floor(timeToMinutes(s.session.start) / 60));
      maxHr = Math.max(maxHr, Math.ceil(timeToMinutes(s.session.end) / 60));
    }
    return {
      startHour: Math.max(6, Math.min(minHr, 9)),
      endHour: Math.min(24, Math.max(maxHr, 21)),
    };
  }, [tt.studyWindow.start, tt.studyWindow.end, todaysClasses, todaysSessions]);

  if (!isReady) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-40 w-full animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="h-80 w-full animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  const hasTimetable = Boolean(timetableEnv) && tt.classes.length > 0;
  const hasPlans = plans.length > 0;

  if (!hasTimetable && !hasPlans) {
    return (
      <div className="space-y-5">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
            {formatDisplayDate(today)}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Today&apos;s Lapang
          </h1>
        </div>

        <section className="rounded-2xl border border-line bg-surface p-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-1 font-mono text-[11px] font-bold text-teal-dark">
            SCHEDULE-CENTERED · ZERO LOGIN
          </span>
          <h2 className="mt-3 text-lg font-bold text-ink">
            What do you work on next?
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
            Anchor your university classes once, drop an assignment brief, and
            Lapang slots every step cleanly into your real free gaps.
          </p>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <Link
              href="/timetable"
              className="pressable inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[10px] bg-teal px-4 py-2.5 text-sm font-bold text-on-brand hover:bg-teal-hover"
            >
              Set up timetable
            </Link>
            <button
              type="button"
              onClick={async () => {
                await loadSampleSemester();
                toast.success("Loaded sample Malaysian semester");
              }}
              className="pressable inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-muted"
            >
              <Sparkles className="h-4 w-4 text-teal-dark" />
              Try sample semester
            </button>
          </div>
        </section>
      </div>
    );
  }

  const overdueSessionsCount = allFlattenedSessions.filter(
    (s) => !s.session.done && s.session.date < today
  ).length;
  const totalUnscheduledHours =
    Math.round(
      plans.reduce(
        (acc, p) =>
          acc + p.data.steps.reduce((sa, st) => sa + st.unscheduled_hours, 0),
        0
      ) * 100
    ) / 100;

  const upcomingIncomplete = allFlattenedSessions
    .filter((s) => !s.session.done && s.session.date >= today)
    .sort((a, b) =>
      a.session.date === b.session.date
        ? a.session.start.localeCompare(b.session.start)
        : a.session.date.localeCompare(b.session.date)
    );
  const upNext = upcomingIncomplete[0];
  const doneCount = todaysSessions.filter((s) => s.session.done).length;
  const allTodayDone =
    todaysSessions.length > 0 && doneCount === todaysSessions.length;
  const todaysRemainingLapangHours =
    Math.round(
      (todaysFreeGaps.reduce((sum, g) => sum + g.durationMin, 0) / 60) * 10
    ) / 10;

  function openSessionSheet(item: (typeof allFlattenedSessions)[number]) {
    setSheetItem({
      kind: "session",
      planId: item.planId,
      planTitle: item.planTitle,
      shortLabel: item.shortLabel,
      color: item.color,
      stepId: item.stepId,
      stepTitle: item.stepTitle,
      sessionId: item.session.id,
      date: item.session.date,
      start: item.session.start,
      end: item.session.end,
      done: item.session.done,
      dueDate: item.dueDate,
      rubricCriterion: item.linkedCriterion,
      rubricWeight: item.rubricWeight,
      rubricQuote: item.rubricQuote,
    });
  }

  function getUpNextTimingBadge(item: (typeof upcomingIncomplete)[number]) {
    if (item.session.date > today) {
      return formatDisplayDate(item.session.date).toUpperCase();
    }
    const nowM = timeToMinutes(now);
    const startM = timeToMinutes(item.session.start);
    const endM = timeToMinutes(item.session.end);
    if (nowM >= startM && nowM < endM) return "IN PROGRESS";
    if (startM > nowM && startM - nowM <= 90) return `IN ${startM - nowM} MIN`;
    return "TODAY";
  }

  async function handleReshuffle() {
    if (plans.length === 0) {
      toast.info("Add an assignment brief first.");
      return;
    }
    const prevPlans = plans;
    const res = await reshufflePlans();
    if (res.totalUnscheduledHours > 0) {
      toast.warning(
        `Reshuffled ${res.totalScheduledHours}h (${res.totalUnscheduledHours}h exceeds daily cap)`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void saveAllPlans(prevPlans);
            },
          },
        }
      );
    } else {
      toast.success(
        `Reshuffled ${res.totalScheduledHours}h across open gaps · 0 clashes`,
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

  async function handleQuickToggleDone(
    item: (typeof allFlattenedSessions)[number]
  ) {
    const wasDone = item.session.done;
    await toggleSessionDone(item.planId, item.stepId, item.session.id);
    toast.success(
      wasDone
        ? `Marked "${item.stepTitle}" undone`
        : `"${item.stepTitle}" marked done`,
      {
        action: {
          label: "Undo",
          onClick: () => {
            void toggleSessionDone(item.planId, item.stepId, item.session.id);
          },
        },
      }
    );
  }

  const hours = Array.from(
    { length: endHour - startHour },
    (_, i) => startHour + i
  );
  const timelineHeightPx = TOP_PAD + (endHour - startHour) * PX_PER_HOUR + 14;
  const minToY = (mins: number) =>
    TOP_PAD + ((mins - startHour * 60) / 60) * PX_PER_HOUR;

  function beginDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    info: {
      kind: "class" | "session";
      id: string;
      start: string;
      end: string;
      label: string;
      planId?: string;
      stepId?: string;
      sessionId?: string;
    }
  ) {
    // Locked unless the user explicitly entered edit mode.
    if (!isEditing || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      kind: info.kind,
      id: info.id,
      pointerId: e.pointerId,
      startClientY: e.clientY,
      origStartMin: timeToMinutes(info.start),
      origEndMin: timeToMinutes(info.end),
      deltaMin: 0,
      moved: false,
      label: info.label,
      planId: info.planId,
      stepId: info.stepId,
      sessionId: info.sessionId,
    });
  }

  function updateDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const rawDy = e.clientY - dragState.startClientY;
    const isMoved = dragState.moved || Math.abs(rawDy) >= 6;
    if (!isMoved) return;

    const rawDeltaMin = Math.round((rawDy / PX_PER_HOUR) * 4) * 15;
    const minDelta = startHour * 60 - dragState.origStartMin;
    const maxDelta = endHour * 60 - dragState.origEndMin;
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, rawDeltaMin));

    if (clampedDelta !== dragState.deltaMin || !dragState.moved) {
      setDragState((prev) =>
        prev ? { ...prev, deltaMin: clampedDelta, moved: true } : null
      );
    }
  }

  async function finishDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    onTap: () => void
  ) {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const snap = dragState;
    setDragState(null);
    if (!isEditing) return;

    if (!snap.moved || snap.deltaMin === 0) {
      if (!snap.moved) onTap();
      return;
    }

    const newStart = minutesToTime(snap.origStartMin + snap.deltaMin);
    const newEnd = minutesToTime(snap.origEndMin + snap.deltaMin);
    const oldStart = minutesToTime(snap.origStartMin);
    const oldEnd = minutesToTime(snap.origEndMin);

    if (snap.kind === "class") {
      await moveFixedClass(snap.id, {
        day: weekday,
        start: newStart,
        end: newEnd,
      });
      toast.success(
        `Moved "${snap.label}" to ${formatDisplayTime(newStart)} – ${formatDisplayTime(newEnd)}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void moveFixedClass(snap.id, {
                day: weekday,
                start: oldStart,
                end: oldEnd,
              });
            },
          },
        }
      );
    } else if (snap.planId && snap.stepId && snap.sessionId) {
      const { planId, stepId, sessionId } = snap;
      await moveStudySession(planId, stepId, sessionId, {
        date: today,
        start: newStart,
        end: newEnd,
      });
      toast.success(
        `Moved "${snap.label}" to ${formatDisplayTime(newStart)} – ${formatDisplayTime(newEnd)}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void moveStudySession(planId, stepId, sessionId, {
                date: today,
                start: oldStart,
                end: oldEnd,
              });
            },
          },
        }
      );
    }
  }

  const nowMin = timeToMinutes(now);
  const showNowLine = nowMin >= startHour * 60 && nowMin <= endHour * 60;
  const nowY = minToY(nowMin);

  type ListEntry =
    | {
        kind: "class";
        id: string;
        start: string;
        end: string;
        title: string;
        venue?: string;
        color?: CourseColorKey;
      }
    | {
        kind: "session";
        id: string;
        start: string;
        end: string;
        item: (typeof todaysSessions)[number];
      }
    | { kind: "gap"; id: string; start: string; end: string };

  const listEntries: ListEntry[] = [
    ...todaysClasses.map((c) => ({
      kind: "class" as const,
      id: c.id,
      start: c.start,
      end: c.end,
      title: c.name,
      venue: c.venue,
      color: c.color,
    })),
    ...todaysSessions.map((item) => ({
      kind: "session" as const,
      id: item.session.id,
      start: item.session.start,
      end: item.session.end,
      item,
    })),
    ...todaysFreeGaps.map((g, idx) => ({
      kind: "gap" as const,
      id: `gap_${idx}_${g.start}`,
      start: g.start,
      end: g.end,
    })),
  ].sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
            {formatDisplayDate(today)}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink">
            Today&apos;s Lapang
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setQuickPickOpen(true)}
            className="pressable inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-lemon bg-lemon-soft px-3.5 py-1.5 text-xs font-bold text-lemon-ink hover:brightness-[0.97]"
          >
            <Zap className="h-3.5 w-3.5" />
            I have time
          </button>
          <button
            type="button"
            data-tour="reshuffle"
            onClick={handleReshuffle}
            aria-label="Reshuffle"
            className="pressable inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-muted sm:px-3.5"
          >
            <RefreshCw className="h-3.5 w-3.5 text-teal-dark" />
            <span className="sr-only sm:not-sr-only">Reshuffle</span>
          </button>
        </div>
      </div>

      {/* Zero-Guilt Behind / Overload Strip */}
      {(overdueSessionsCount > 0 || totalUnscheduledHours > 0) && (
        <section className="flex items-center justify-between gap-3 rounded-xl border border-urgent-border bg-urgent-bg px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-urgent-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-urgent" />
            <span>
              {overdueSessionsCount > 0
                ? `${overdueSessionsCount} past session(s) missed — reshuffle into fresh gaps.`
                : `${totalUnscheduledHours}h exceeds your ${tt.maxHoursPerDay}h daily cap.`}
            </span>
          </div>
          {overdueSessionsCount > 0 ? (
            <button
              type="button"
              onClick={handleReshuffle}
              className="pressable shrink-0 cursor-pointer rounded-lg border border-urgent-border bg-surface px-2.5 py-1 text-xs font-bold text-urgent"
            >
              Fix now
            </button>
          ) : (
            <Link
              href="/timetable"
              className="pressable shrink-0 rounded-lg border border-urgent-border bg-surface px-2.5 py-1 text-xs font-bold text-urgent"
            >
              Adjust cap
            </Link>
          )}
        </section>
      )}

      {/* Calm Day-Complete Celebration Banner (UX Feedback #5) */}
      {allTodayDone && (
        <section className="flex items-center gap-3.5 rounded-[14px] border-[1.5px] border-teal bg-teal-soft px-4 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-teal text-on-brand">
            <Check className="h-5 w-5 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-teal-dark">
              All {todaysSessions.length} session(s) done for{" "}
              {formatDisplayDate(today)}
            </p>
            <p className="text-xs font-medium text-ink">
              {todaysRemainingLapangHours > 0
                ? `You earned ${todaysRemainingLapangHours}h of guilt-free lapang today. Rest up or tap a gap to pull work ahead.`
                : "Everything scheduled for today is wrapped up."}
            </p>
          </div>
        </section>
      )}

      {/* Compact Up Next Hero Card */}
      {upNext ? (
        <section
          data-tour="up-next"
          className="rounded-[14px] border-[1.5px] border-teal bg-surface p-3.5 sm:p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{
                backgroundColor: upNext.color.bg,
                color: upNext.color.ink,
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: upNext.color.dot }}
              />
              {upNext.shortLabel}
            </span>
            <span className="font-mono text-[10px] font-bold text-teal-dark uppercase">
              {getUpNextTimingBadge(upNext)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => openSessionSheet(upNext)}
            className="mt-2.5 block w-full cursor-pointer text-left"
          >
            <h2 className="text-[15px] leading-snug font-bold text-ink hover:text-teal-dark">
              {upNext.stepTitle}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] font-medium text-ink-secondary">
              {formatDisplayTime(upNext.session.start)} –{" "}
              {formatDisplayTime(upNext.session.end)} ·{" "}
              {formatDurationLabel(upNext.session.start, upNext.session.end)}
              {upNext.rubricWeight !== null
                ? ` · ${upNext.rubricWeight}% Rubric`
                : upNext.linkedCriterion
                  ? ` · ${upNext.linkedCriterion}`
                  : ""}
            </p>
          </button>

          <div className="mt-3 flex items-center gap-2">
            <Link
              href={`/focus?planId=${encodeURIComponent(upNext.planId)}&stepId=${encodeURIComponent(upNext.stepId)}&sessionId=${encodeURIComponent(upNext.session.id)}`}
              className="pressable inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-teal px-3.5 py-2 text-[13px] font-bold text-on-brand hover:bg-teal-hover"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start focus
            </Link>
            <button
              type="button"
              onClick={() => handleQuickToggleDone(upNext)}
              className="pressable inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-[13px] font-semibold text-ink hover:bg-muted"
            >
              <Check className="h-3.5 w-3.5 text-teal-dark" />
              Mark done
            </button>
          </div>
        </section>
      ) : (
        !allTodayDone && (
          <section className="rounded-[14px] border border-line bg-surface p-4">
            <p className="text-sm font-bold text-ink">
              Nothing scheduled ahead—your lapang time is yours
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Drop a new assignment brief whenever your next coursework drops.
            </p>
            <Link
              href="/start"
              className="pressable mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-teal-soft px-3.5 py-1.5 text-xs font-bold text-teal-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Add assignment brief
            </Link>
          </section>
        )
      )}

      {/* Section Header + Sliding Timeline / List Toggle */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
              TODAY&apos;S TIMELINE
            </h2>
            <span className="font-mono text-[11px] font-medium text-ink-subtle">
              {doneCount}/{todaysSessions.length} done · {tt.maxHoursPerDay}h
              cap
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {scheduleMode === "timeline" && (
              <EditScheduleButton
                size="sm"
                isEditing={isEditing}
                onToggle={toggleEditing}
              />
            )}
            <SlidingSegmented
              size="sm"
              value={scheduleMode}
              onChange={setScheduleMode}
              options={[
                { value: "timeline", label: "Timeline" },
                { value: "list", label: "List" },
              ]}
            />
          </div>
        </div>

        {isEditing && scheduleMode === "timeline" && (
          <EditModeBanner message="Drag a block up or down to move it. Moving a class changes it for every week." />
        )}

        {scheduleMode === "timeline" ? (
          <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
            <div
              style={{ height: `${timelineHeightPx}px` }}
              className="relative w-full"
            >
              <div className="pointer-events-none absolute inset-y-0 left-[54px] w-px bg-muted" />

              {hours.map((hr) => {
                const y = minToY(hr * 60);
                const hidesLabel =
                  showNowLine && Math.abs(nowMin - hr * 60) < 22;
                return (
                  <div
                    key={hr}
                    style={{ top: `${y}px` }}
                    className="pointer-events-none absolute inset-x-0"
                  >
                    {!hidesLabel && (
                      <span className="absolute -top-2 left-2 font-mono text-[10px] font-medium text-ink-subtle">
                        {String(hr).padStart(2, "0")}:00
                      </span>
                    )}
                    <div className="ml-[54px] h-px bg-muted" />
                  </div>
                );
              })}

              {/* Interactive Proportional Event Track (Every block opens smooth Vaul bottom sheet!) */}
              <div className="absolute inset-y-0 right-2 left-[62px]">
                {/* Fixed University Classes (Drag vertically to reschedule, tap to open sheet) */}
                {todaysClasses.map((cls) => {
                  const sMin = timeToMinutes(cls.start);
                  const eMin = timeToMinutes(cls.end);
                  const top = minToY(sMin) + 2;
                  const height = Math.max(
                    34,
                    ((eMin - sMin) / 60) * PX_PER_HOUR - 4
                  );
                  const col =
                    COURSE_COLORS[cls.color ?? pickCourseColor(cls.name)];
                  const isDragging =
                    dragState?.kind === "class" &&
                    dragState.id === cls.id &&
                    dragState.moved;
                  const dragDyPx = isDragging
                    ? (dragState.deltaMin / 60) * PX_PER_HOUR
                    : 0;
                  const liveStart = isDragging
                    ? minutesToTime(sMin + dragState.deltaMin)
                    : cls.start;
                  const liveEnd = isDragging
                    ? minutesToTime(eMin + dragState.deltaMin)
                    : cls.end;
                  const openClassSheet = () =>
                    setSheetItem({
                      kind: "class",
                      classId: cls.id,
                      date: today,
                      name: cls.name,
                      start: cls.start,
                      end: cls.end,
                      venue: cls.venue,
                      color: cls.color,
                    });

                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => {
                        if (!isEditing) openClassSheet();
                      }}
                      onPointerDown={(e) =>
                        beginDrag(e, {
                          kind: "class",
                          id: cls.id,
                          start: cls.start,
                          end: cls.end,
                          label: cls.name,
                        })
                      }
                      onPointerMove={updateDrag}
                      onPointerUp={(e) => finishDrag(e, openClassSheet)}
                      onPointerCancel={() => setDragState(null)}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: col.bg,
                        borderColor: isDragging
                          ? "var(--brand-teal)"
                          : isEditing
                            ? col.dot
                            : col.border,
                        transform: isDragging
                          ? `translateY(${dragDyPx}px) scale(1.015)`
                          : undefined,
                      }}
                      className={`absolute inset-x-0 flex items-start justify-between gap-2 overflow-hidden rounded-[10px] border px-3 py-2 text-left ${scheduleBlockStateClass(
                        isEditing,
                        isDragging
                      )}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: col.dot }}
                          />
                          <p className="truncate text-xs font-bold text-ink">
                            {cls.name}
                          </p>
                        </div>
                        {height >= 44 && (
                          <p
                            style={{ color: col.ink }}
                            className="mt-0.5 truncate font-mono text-[10px] font-medium opacity-85"
                          >
                            {liveStart} – {liveEnd}
                            {cls.venue ? ` · ${cls.venue}` : ""}
                          </p>
                        )}
                      </div>
                      <span
                        style={{ color: isDragging ? "var(--ink-on-brand)" : col.ink }}
                        className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          isDragging ? "bg-teal" : "bg-surface/80"
                        }`}
                      >
                        {isDragging ? `${liveStart}` : "CLASS"}
                      </span>
                    </button>
                  );
                })}

                {/* Open Lapang Free Gaps */}
                {todaysFreeGaps.map((g, idx) => {
                  const top = minToY(g.startMin) + 2;
                  const height = Math.max(
                    38,
                    ((g.endMin - g.startMin) / 60) * PX_PER_HOUR - 4
                  );
                  return (
                    <button
                      key={`gap_${idx}_${g.start}`}
                      type="button"
                      data-tour={idx === 0 ? "gap" : undefined}
                      onClick={() =>
                        setSheetItem({
                          kind: "gap",
                          date: today,
                          start: g.start,
                          end: g.end,
                        })
                      }
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="pressable absolute inset-x-0 flex cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[10px] border border-dashed border-teal bg-canvas/90 px-3 py-1.5 text-left hover:bg-teal-soft/50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-teal-dark">
                          {formatDurationLabel(g.start, g.end)} lapang gap
                        </p>
                        {height >= 46 && (
                          <p className="truncate font-mono text-[10px] text-ink-subtle">
                            {g.start} – {g.end} · Tap to pull work or rest
                          </p>
                        )}
                      </div>
                      <span className="inline-flex min-h-[26px] shrink-0 items-center gap-1 rounded-md bg-teal-soft px-2 py-0.5 text-[10px] font-bold text-teal-dark">
                        <ArrowDownToLine className="h-3 w-3" />+ Pull
                      </span>
                    </button>
                  );
                })}

                {/* Slotted Assignment Study Sessions (Drag vertically to reschedule, tap to open sheet) */}
                {todaysSessions.map((item) => {
                  const sMin = timeToMinutes(item.session.start);
                  const eMin = timeToMinutes(item.session.end);
                  const top = minToY(sMin) + 2;
                  const height = Math.max(
                    38,
                    ((eMin - sMin) / 60) * PX_PER_HOUR - 4
                  );
                  const isDone = item.session.done;
                  const isActiveUpNext =
                    upNext?.session.id === item.session.id && !isDone;
                  const isDragging =
                    dragState?.kind === "session" &&
                    dragState.id === item.session.id &&
                    dragState.moved;
                  const dragDyPx = isDragging
                    ? (dragState.deltaMin / 60) * PX_PER_HOUR
                    : 0;
                  const liveStart = isDragging
                    ? minutesToTime(sMin + dragState.deltaMin)
                    : item.session.start;
                  const liveEnd = isDragging
                    ? minutesToTime(eMin + dragState.deltaMin)
                    : item.session.end;

                  return (
                    <button
                      key={item.session.id}
                      type="button"
                      onClick={() => {
                        if (!isEditing) openSessionSheet(item);
                      }}
                      onPointerDown={(e) =>
                        beginDrag(e, {
                          kind: "session",
                          id: item.session.id,
                          start: item.session.start,
                          end: item.session.end,
                          label: item.stepTitle,
                          planId: item.planId,
                          stepId: item.stepId,
                          sessionId: item.session.id,
                        })
                      }
                      onPointerMove={updateDrag}
                      onPointerUp={(e) =>
                        finishDrag(e, () => openSessionSheet(item))
                      }
                      onPointerCancel={() => setDragState(null)}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: isDone
                          ? "var(--bg-muted)"
                          : isActiveUpNext
                            ? "var(--brand-teal-soft)"
                            : item.color.bg,
                        borderColor: isDragging
                          ? "var(--brand-teal)"
                          : isDone
                            ? "var(--border-line)"
                            : isActiveUpNext
                              ? "var(--brand-teal)"
                              : item.color.dot,
                        borderWidth: isActiveUpNext || isDragging ? "1.5px" : "1px",
                        transform: isDragging
                          ? `translateY(${dragDyPx}px) scale(1.015)`
                          : undefined,
                      }}
                      className={`absolute inset-x-0 flex items-start justify-between gap-2 overflow-hidden rounded-[10px] border px-3 py-2 text-left ${scheduleBlockStateClass(
                        isEditing,
                        isDragging
                      )}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color.dot }}
                          />
                          <p
                            className={`truncate text-xs transition-colors duration-150 ${
                              isDone
                                ? "font-medium text-ink-subtle line-through"
                                : "font-bold text-ink"
                            }`}
                          >
                            {item.stepTitle}
                          </p>
                        </div>
                        {height >= 46 && (
                          <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-ink-secondary">
                            {liveStart} – {liveEnd} · {item.shortLabel}
                            {item.rubricWeight !== null
                              ? ` · ${item.rubricWeight}%`
                              : ""}
                          </p>
                        )}
                      </div>

                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          isDragging
                            ? "bg-teal text-on-brand"
                            : isDone
                              ? "bg-teal-soft text-teal-dark"
                              : isActiveUpNext
                                ? "bg-teal text-on-brand"
                                : "border border-line bg-surface/90 text-ink-secondary"
                        }`}
                      >
                        {isDragging
                          ? liveStart
                          : isDone
                            ? "Done"
                            : isActiveUpNext
                              ? "NEXT"
                              : "Open"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Live Current Time Indicator */}
              {showNowLine && (
                <div
                  style={{ top: `${nowY}px` }}
                  className="pointer-events-none absolute right-2 left-0 z-10 flex items-center"
                >
                  <span className="ml-1.5 rounded bg-teal px-1.5 py-0.5 font-mono text-[9px] leading-none font-bold text-on-brand">
                    {now}
                  </span>
                  <span className="ml-1.5 h-2 w-2 shrink-0 rounded-full bg-teal" />
                  <span className="h-[2px] flex-1 bg-teal" />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {listEntries.map((entry) => {
              if (entry.kind === "class") {
                const dur =
                  Math.round(durationHours(entry.start, entry.end) * 10) / 10;
                const col =
                  COURSE_COLORS[entry.color ?? pickCourseColor(entry.title)];
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() =>
                      setSheetItem({
                        kind: "class",
                        classId: entry.id,
                        date: today,
                        name: entry.title,
                        start: entry.start,
                        end: entry.end,
                        venue: entry.venue,
                        color: entry.color,
                      })
                    }
                    style={{
                      backgroundColor: col.bg,
                      borderColor: col.border,
                    }}
                    className="pressable flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left"
                  >
                    <span
                      style={{ color: col.ink }}
                      className="w-12 shrink-0 font-mono text-[11px] font-semibold"
                    >
                      {entry.start}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: col.dot }}
                        />
                        <p className="truncate text-[13px] font-semibold text-ink">
                          {entry.title}
                        </p>
                      </div>
                      <p
                        style={{ color: col.ink }}
                        className="truncate text-[11px] opacity-85"
                      >
                        {entry.venue ? `${entry.venue} · ` : ""}
                        {dur}h fixed
                      </p>
                    </div>
                    <span
                      style={{ color: col.ink }}
                      className="rounded bg-surface/80 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                    >
                      CLASS
                    </span>
                  </button>
                );
              }
              if (entry.kind === "gap") {
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() =>
                      setSheetItem({
                        kind: "gap",
                        date: today,
                        start: entry.start,
                        end: entry.end,
                      })
                    }
                    className="pressable flex w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-teal bg-canvas px-3.5 py-3 text-left"
                  >
                    <span className="w-12 shrink-0 font-mono text-[11px] font-semibold text-teal-dark">
                      {entry.start}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-teal-dark">
                        {formatDurationLabel(entry.start, entry.end)} lapang gap
                      </p>
                      <p className="truncate text-[11px] text-ink-subtle">
                        {formatDisplayTime(entry.start)} –{" "}
                        {formatDisplayTime(entry.end)}
                      </p>
                    </div>
                    <span className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg bg-teal-soft px-2.5 py-1 text-[11px] font-bold text-teal-dark">
                      + Pull
                    </span>
                  </button>
                );
              }
              const { item } = entry;
              const isDone = item.session.done;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => openSessionSheet(item)}
                  className={`pressable flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-left ${
                    isDone ? "border-line bg-muted" : "border-line bg-surface"
                  }`}
                >
                  <span className="w-12 shrink-0 font-mono text-[11px] font-semibold text-ink-secondary">
                    {entry.start}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color.dot }}
                      />
                      <p
                        className={`truncate text-[13px] ${
                          isDone
                            ? "font-medium text-ink-subtle line-through"
                            : "font-semibold text-ink"
                        }`}
                      >
                        {item.stepTitle}
                      </p>
                    </div>
                    <p className="truncate text-[11px] text-ink-subtle">
                      {item.shortLabel} ·{" "}
                      {formatDurationLabel(entry.start, entry.end)}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      isDone
                        ? "bg-teal-soft text-teal-dark"
                        : "border border-line bg-canvas text-ink-secondary"
                    }`}
                  >
                    {isDone ? "Done" : "Open"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Restore Cancelled Classes Pill (Gap #4) */}
      {cancelledTodayCount > 0 && (
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs">
          <span className="text-ink-secondary">
            {cancelledTodayCount} class{cancelledTodayCount > 1 ? "es" : ""}{" "}
            cancelled today
          </span>
          <button
            type="button"
            onClick={async () => {
              await restoreCancelledClassesForDate(today);
              toast.success("Restored cancelled class(es) for today");
            }}
            className="pressable cursor-pointer rounded-lg bg-teal-soft px-2.5 py-1 text-xs font-bold text-teal-dark"
          >
            Restore
          </button>
        </div>
      )}

      {/* Unified Smooth Vaul Bottom Sheet */}
      <ScheduleBottomSheet item={sheetItem} onClose={() => setSheetItem(null)} />
      <QuickPickSheet open={quickPickOpen} onOpenChange={setQuickPickOpen} />
      <CheckinSheet onOpenChange={setCheckinOpen} />
      <FirstRunTour enabled={!sheetItem && !quickPickOpen && !checkinOpen} />
    </div>
  );
}
