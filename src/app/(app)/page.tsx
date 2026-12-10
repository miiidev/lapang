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
} from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { COURSE_COLORS } from "@/lib/courseColors";
import {
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  getWeekdayIndex,
} from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { pullNextSessionIntoGap } from "@/lib/schedule/move";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import { durationHours, durationMinutes, timeToMinutes } from "@/lib/schedule/time";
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
    reshufflePlans,
    saveAllPlans,
    loadSampleSemester,
  } = useLapang();

  const [today, setToday] = useState(() => getTodayMY());
  const [now, setNow] = useState(() => getNowTimeMY());
  const [scheduleMode, setScheduleMode] = useState<"timeline" | "list">(
    "timeline"
  );

  // Keep live Google Calendar time indicator accurate every 30s
  useEffect(() => {
    const id = window.setInterval(() => {
      setToday(getTodayMY());
      setNow(getNowTimeMY());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;
  const weekday = getWeekdayIndex(today);

  const allFlattenedSessions = useMemo(
    () =>
      plans.flatMap((plan) => {
        const colorKey = plan.data.color ?? "teal";
        const token = COURSE_COLORS[colorKey];
        const label = plan.data.shortLabel ?? plan.title;
        return plan.data.steps.flatMap((step) => {
          const rubricWeight = plan.data.rubric.find(
            (r) =>
              step.linked_criterion &&
              r.criterion.toLowerCase() === step.linked_criterion.toLowerCase()
          )?.weight_percent;

          return step.sessions.map((session) => ({
            planId: plan.id,
            planTitle: plan.title,
            shortLabel: label,
            color: token,
            stepId: step.id,
            stepTitle: step.title,
            linkedCriterion: step.linked_criterion,
            rubricWeight: rubricWeight ?? null,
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

  const todaysClasses = useMemo(
    () => tt.classes.filter((c) => c.day === weekday),
    [tt.classes, weekday]
  );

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

  // Compute Google Calendar hourly bounds cleanly around studyWindow + today's events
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
        <div className="h-7 w-40 rounded-lg bg-muted" />
        <div className="h-44 w-full rounded-2xl border border-line bg-surface" />
        <div className="h-80 w-full rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  const hasTimetable = Boolean(timetableEnv) && tt.classes.length > 0;
  const hasPlans = plans.length > 0;

  if (!hasTimetable && !hasPlans) {
    return (
      <div className="space-y-5">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal uppercase">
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
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[10px] bg-teal px-4 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-teal-hover"
            >
              Set up timetable
            </Link>
            <button
              type="button"
              onClick={async () => {
                await loadSampleSemester();
                toast.success("Loaded sample Malaysian semester");
              }}
              className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-muted"
            >
              <Sparkles className="h-4 w-4 text-teal" />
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
  const hasFuturePullable = upcomingIncomplete.some(
    (s) => s.session.date > today
  );
  const doneCount = todaysSessions.filter((s) => s.session.done).length;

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
    const res = await reshufflePlans();
    if (res.totalUnscheduledHours > 0) {
      toast.warning(
        `Reshuffled ${res.totalScheduledHours}h (${res.totalUnscheduledHours}h didn't fit before deadline)`
      );
    } else {
      toast.success(
        `Reshuffled ${res.totalScheduledHours}h cleanly across open gaps`
      );
    }
  }

  async function handlePullGap(gapStart: string, gapEnd: string) {
    const pulled = pullNextSessionIntoGap({
      plans,
      timetable: tt,
      gapDate: today,
      gapStart,
      gapEnd,
      today,
      now,
    });
    if (!pulled) {
      toast.info(
        "No future sessions can be pulled into this gap (daily cap reached or no upcoming tasks)."
      );
      return;
    }
    await saveAllPlans(pulled.updatedPlans);
    toast.success(
      `Pulled "${pulled.pulledTitle}" into ${formatDisplayTime(pulled.placedStart)}`
    );
  }

  // Google Calendar timeline math
  const hours = Array.from(
    { length: endHour - startHour },
    (_, i) => startHour + i
  );
  const timelineHeightPx = TOP_PAD + (endHour - startHour) * PX_PER_HOUR + 14;
  const minToY = (mins: number) =>
    TOP_PAD + ((mins - startHour * 60) / 60) * PX_PER_HOUR;

  const nowMin = timeToMinutes(now);
  const showNowLine = nowMin >= startHour * 60 && nowMin <= endHour * 60;
  const nowY = minToY(nowMin);

  // List fallback entries
  type ListEntry =
    | {
        kind: "class";
        id: string;
        start: string;
        end: string;
        title: string;
        venue?: string;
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
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal uppercase">
            {formatDisplayDate(today)}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Today&apos;s Lapang
          </h1>
        </div>

        <button
          type="button"
          onClick={handleReshuffle}
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-muted"
        >
          <RefreshCw className="h-3.5 w-3.5 text-teal" />
          Reshuffle
        </button>
      </div>

      {/* Zero-Guilt Behind / Overload Strip */}
      {(overdueSessionsCount > 0 || totalUnscheduledHours > 0) && (
        <section className="flex items-center justify-between gap-3 rounded-xl border border-urgent-border bg-urgent-bg px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-urgent-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-urgent" />
            <span>
              {overdueSessionsCount > 0
                ? `${overdueSessionsCount} past session(s) missed — reshuffle into fresh gaps.`
                : `${totalUnscheduledHours}h couldn't fit under your ${tt.maxHoursPerDay}h daily cap.`}
            </span>
          </div>
          {overdueSessionsCount > 0 && (
            <button
              type="button"
              onClick={handleReshuffle}
              className="shrink-0 cursor-pointer rounded-lg border border-urgent-border bg-surface px-2.5 py-1 text-xs font-bold text-urgent"
            >
              Fix now
            </button>
          )}
        </section>
      )}

      {/* Compact Up Next Hero Card (Matches Figma 01b) */}
      {upNext ? (
        <section className="rounded-[14px] border-[1.5px] border-teal bg-surface p-3.5 sm:p-4">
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
            <span className="font-mono text-[10px] font-bold text-teal uppercase">
              {getUpNextTimingBadge(upNext)}
            </span>
          </div>

          <h2 className="mt-2.5 text-[15px] leading-snug font-bold text-ink">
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

          <div className="mt-3 flex items-center gap-2">
            <Link
              href={`/focus?planId=${encodeURIComponent(upNext.planId)}&stepId=${encodeURIComponent(upNext.stepId)}&sessionId=${encodeURIComponent(upNext.session.id)}`}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-teal px-3.5 py-2 text-[13px] font-bold text-white transition-colors duration-150 hover:bg-teal-hover"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start focus
            </Link>
            <button
              type="button"
              onClick={async () => {
                await toggleSessionDone(
                  upNext.planId,
                  upNext.stepId,
                  upNext.session.id
                );
                toast.success("Session marked done");
              }}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-[13px] font-semibold text-ink transition-colors duration-150 hover:bg-muted"
            >
              <Check className="h-3.5 w-3.5 text-teal" />
              Mark done
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-[14px] border border-line bg-surface p-4">
          <p className="text-sm font-bold text-ink">
            Nothing scheduled ahead—your lapang time is yours
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Drop a new assignment brief whenever your next coursework drops.
          </p>
          <Link
            href="/start"
            className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-teal-soft px-3.5 py-1.5 text-xs font-bold text-teal-dark"
          >
            <Plus className="h-3.5 w-3.5" />
            Add assignment brief
          </Link>
        </section>
      )}

      {/* Section Header + Timeline / List Toggle */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
              TODAY&apos;S TIMELINE
            </h2>
            <span className="font-mono text-[11px] font-medium text-ink-subtle">
              {doneCount}/{todaysSessions.length} done · {tt.maxHoursPerDay}h
              cap
            </span>
          </div>

          <div className="inline-flex rounded-lg bg-muted p-0.5">
            {(["timeline", "list"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setScheduleMode(m)}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  scheduleMode === m
                    ? "bg-surface text-ink"
                    : "text-ink-secondary"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {scheduleMode === "timeline" ? (
          /* Google Calendar Style Proportional Hourly Day View (Matches Figma 01b) */
          <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
            <div
              style={{ height: `${timelineHeightPx}px` }}
              className="relative w-full"
            >
              {/* Left Time Rail Divider */}
              <div className="pointer-events-none absolute inset-y-0 left-[54px] w-px bg-muted" />

              {/* Hour Gridlines & Labels */}
              {hours.map((hr) => {
                const y = minToY(hr * 60);
                // Avoid colliding with the live Deep Teal current-time pill (Google Calendar behavior)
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

              {/* Event Track (Fixed Classes + Study Sessions + Dashed Lapang Gaps) */}
              <div className="absolute inset-y-0 right-2 left-[62px]">
                {/* Fixed University Classes */}
                {todaysClasses.map((cls) => {
                  const sMin = timeToMinutes(cls.start);
                  const eMin = timeToMinutes(cls.end);
                  const top = minToY(sMin) + 2;
                  const height = Math.max(
                    34,
                    ((eMin - sMin) / 60) * PX_PER_HOUR - 4
                  );
                  return (
                    <div
                      key={cls.id}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="absolute inset-x-0 flex items-start justify-between gap-2 overflow-hidden rounded-[10px] border border-class-border bg-class-bg px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">
                          {cls.name}
                        </p>
                        {height >= 44 && (
                          <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-class-ink">
                            {cls.start} – {cls.end}
                            {cls.venue ? ` · ${cls.venue}` : ""}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-md bg-[#D6E0E8] px-1.5 py-0.5 font-mono text-[10px] font-bold text-class-ink uppercase">
                        CLASS
                      </span>
                    </div>
                  );
                })}

                {/* Open Lapang Free Gaps (Dashed Teal Blocks with inline + Pull) */}
                {todaysFreeGaps.map((g, idx) => {
                  const top = minToY(g.startMin) + 2;
                  const height = Math.max(
                    38,
                    ((g.endMin - g.startMin) / 60) * PX_PER_HOUR - 4
                  );
                  return (
                    <div
                      key={`gap_${idx}_${g.start}`}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="absolute inset-x-0 flex items-center justify-between gap-2 overflow-hidden rounded-[10px] border border-dashed border-teal bg-canvas/90 px-3 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-teal-dark">
                          {formatDurationLabel(g.start, g.end)} lapang gap
                        </p>
                        {height >= 46 && (
                          <p className="truncate font-mono text-[10px] text-ink-subtle">
                            {g.start} – {g.end} · Open free time
                          </p>
                        )}
                      </div>
                      {hasFuturePullable && (
                        <button
                          type="button"
                          onClick={() => handlePullGap(g.start, g.end)}
                          className="inline-flex min-h-[28px] shrink-0 cursor-pointer items-center gap-1 rounded-md bg-teal-soft px-2 py-1 text-[10px] font-bold text-teal-dark transition-colors hover:bg-teal hover:text-white"
                        >
                          <ArrowDownToLine className="h-3 w-3" />+ Pull
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Slotted Assignment Study Sessions */}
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

                  return (
                    <div
                      key={item.session.id}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: isDone
                          ? "#E8EFF1"
                          : isActiveUpNext
                            ? "#E4F4F6"
                            : item.color.bg,
                        borderColor: isDone
                          ? "#D6E0E4"
                          : isActiveUpNext
                            ? "#0D7482"
                            : item.color.dot,
                        borderWidth: isActiveUpNext ? "1.5px" : "1px",
                      }}
                      className="absolute inset-x-0 flex items-start justify-between gap-2 overflow-hidden rounded-[10px] border px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color.dot }}
                          />
                          <Link
                            href={`/focus?planId=${encodeURIComponent(item.planId)}&stepId=${encodeURIComponent(item.stepId)}&sessionId=${encodeURIComponent(item.session.id)}`}
                            className={`truncate text-xs hover:underline ${
                              isDone
                                ? "font-medium text-ink-subtle line-through"
                                : "font-bold text-ink"
                            }`}
                          >
                            {item.stepTitle}
                          </Link>
                        </div>
                        {height >= 46 && (
                          <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-ink-secondary">
                            {item.session.start} – {item.session.end} ·{" "}
                            {item.shortLabel}
                            {item.rubricWeight !== null
                              ? ` · ${item.rubricWeight}%`
                              : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isActiveUpNext && (
                          <Link
                            href={`/focus?planId=${encodeURIComponent(item.planId)}&stepId=${encodeURIComponent(item.stepId)}&sessionId=${encodeURIComponent(item.session.id)}`}
                            className="rounded-md bg-teal px-2 py-0.5 font-mono text-[10px] font-bold text-white uppercase"
                          >
                            NEXT
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            toggleSessionDone(
                              item.planId,
                              item.stepId,
                              item.session.id
                            )
                          }
                          className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            isDone
                              ? "bg-teal-soft text-teal-dark"
                              : "border border-line bg-surface/90 text-ink-secondary hover:bg-surface"
                          }`}
                        >
                          {isDone ? "Done" : "Tick"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Google Calendar Live Current Time Indicator */}
              {showNowLine && (
                <div
                  style={{ top: `${nowY}px` }}
                  className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                >
                  <span className="ml-1.5 rounded bg-teal px-1.5 py-0.5 font-mono text-[9px] leading-none font-bold text-white">
                    {now}
                  </span>
                  <span className="ml-1.5 h-2 w-2 shrink-0 rounded-full bg-teal" />
                  <span className="h-[2px] flex-1 bg-teal" />
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Compact List View Fallback */
          <div className="space-y-2">
            {listEntries.map((entry) => {
              if (entry.kind === "class") {
                const dur =
                  Math.round(durationHours(entry.start, entry.end) * 10) / 10;
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 rounded-xl border border-class-border bg-class-bg px-3.5 py-3"
                  >
                    <span className="w-12 shrink-0 font-mono text-[11px] font-semibold text-class-ink">
                      {entry.start}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">
                        {entry.title}
                      </p>
                      <p className="truncate text-[11px] text-class-ink">
                        {entry.venue ? `${entry.venue} · ` : ""}
                        {dur}h fixed
                      </p>
                    </div>
                    <span className="font-mono text-[10px] font-semibold text-class-ink uppercase">
                      CLASS
                    </span>
                  </div>
                );
              }
              if (entry.kind === "gap") {
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 rounded-xl border border-dashed border-teal bg-canvas px-3.5 py-3"
                  >
                    <span className="w-12 shrink-0 font-mono text-[11px] font-semibold text-teal">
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
                    {hasFuturePullable && (
                      <button
                        type="button"
                        onClick={() => handlePullGap(entry.start, entry.end)}
                        className="inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-teal-soft px-2.5 py-1 text-[11px] font-bold text-teal-dark"
                      >
                        + Pull
                      </button>
                    )}
                  </div>
                );
              }
              const { item } = entry;
              const isDone = item.session.done;
              return (
                <div
                  key={entry.id}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 ${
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
                      <Link
                        href={`/focus?planId=${encodeURIComponent(item.planId)}&stepId=${encodeURIComponent(item.stepId)}&sessionId=${encodeURIComponent(item.session.id)}`}
                        className={`truncate text-[13px] hover:underline ${
                          isDone
                            ? "font-medium text-ink-subtle line-through"
                            : "font-semibold text-ink"
                        }`}
                      >
                        {item.stepTitle}
                      </Link>
                    </div>
                    <p className="truncate text-[11px] text-ink-subtle">
                      {item.shortLabel} ·{" "}
                      {formatDurationLabel(entry.start, entry.end)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      toggleSessionDone(
                        item.planId,
                        item.stepId,
                        item.session.id
                      )
                    }
                    className={`min-h-[32px] shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      isDone
                        ? "bg-teal-soft text-teal-dark"
                        : "border border-line bg-canvas text-ink-secondary"
                    }`}
                  >
                    {isDone ? "Done" : "Tick"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
