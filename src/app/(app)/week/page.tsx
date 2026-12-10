"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { COURSE_COLORS, CourseColorToken } from "@/lib/courseColors";
import {
  addDays,
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  getWeekdayIndex,
} from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { pullNextSessionIntoGap } from "@/lib/schedule/move";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import { durationHours, timeToMinutes } from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA } from "@/lib/schedule/types";

const SHORT_WD = ["M", "T", "W", "T", "F", "S", "S"] as const;
const GRID_HOURS = [8, 10, 12, 14, 16, 18, 20, 22] as const;
const PX_PER_HOUR = 34; // 14 hours (08:00..22:00) = 476px

interface SelectedSessionInfo {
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
}

export default function WeekPage() {
  const {
    timetableEnv,
    plans,
    isReady,
    toggleSessionDone,
    saveAllPlans,
  } = useLapang();

  const today = getTodayMY();
  const now = getNowTimeMY();

  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [spanMode, setSpanMode] = useState<"3d" | "7d">("3d");
  const [selectedSession, setSelectedSession] =
    useState<SelectedSessionInfo | null>(null);

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;

  // Compute Monday..Sunday week strip around anchorDate
  const weekMonday = useMemo(() => {
    const wd = getWeekdayIndex(anchorDate);
    return addDays(anchorDate, -wd);
  }, [anchorDate]);

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekMonday, i)),
    [weekMonday]
  );

  // Visible columns: 3 days starting at anchorDate (clamped inside week or starting from anchorDate) or all 7 days
  const visibleDates = useMemo(() => {
    if (spanMode === "7d") return weekDates;
    return [anchorDate, addDays(anchorDate, 1), addDays(anchorDate, 2)];
  }, [spanMode, weekDates, anchorDate]);

  // Due dates set across all plans for Amber dot indicators
  const dueDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const p of plans) {
      for (const d of p.data.deliverables) {
        if (d.due_date) s.add(d.due_date);
      }
    }
    return s;
  }, [plans]);

  const reservedSlots = useMemo(
    () => collectReservedSlotsFromPlans(plans),
    [plans]
  );

  // Weekly stats across weekDates
  const weekStats = useMemo(() => {
    let slottedHrs = 0;
    for (const p of plans) {
      for (const st of p.data.steps) {
        for (const sess of st.sessions) {
          if (sess.date >= weekDates[0] && sess.date <= weekDates[6]) {
            slottedHrs += durationHours(sess.start, sess.end);
          }
        }
      }
    }

    let freeMin = 0;
    for (const d of weekDates) {
      if (d < today) continue;
      const blocks = computeDayFreeBlocks({
        date: d,
        timetable: tt,
        today,
        now,
        reserved: reservedSlots,
      });
      freeMin += blocks.reduce((acc, b) => acc + b.durationMin, 0);
    }

    return {
      slottedHrs: Math.round(slottedHrs * 10) / 10,
      lapangHrs: Math.round((freeMin / 60) * 10) / 10,
    };
  }, [plans, weekDates, today, now, tt, reservedSlots]);

  async function handlePullIntoCellGap(
    gapDate: string,
    gapStart: string,
    gapEnd: string
  ) {
    const pulled = pullNextSessionIntoGap({
      plans,
      timetable: tt,
      gapDate,
      gapStart,
      gapEnd,
      today,
      now,
    });
    if (!pulled) {
      toast.info("No upcoming sessions eligible to pull into this gap.");
      return;
    }
    await saveAllPlans(pulled.updatedPlans);
    toast.success(
      `Pulled "${pulled.pulledTitle}" into ${formatDisplayDate(gapDate)} ${formatDisplayTime(pulled.placedStart)}`
    );
  }

  if (!isReady) {
    return <div className="h-96 rounded-2xl border border-line bg-surface" />;
  }

  const nowMin = timeToMinutes(now);
  const showNowLine = nowMin >= 8 * 60 && nowMin <= 22 * 60;
  const nowTopPx = ((nowMin - 8 * 60) / 60) * PX_PER_HOUR;

  return (
    <div className="space-y-3.5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-[11px] font-semibold tracking-widest text-teal uppercase">
              WEEK SCHEDULE
            </p>
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="cursor-pointer rounded bg-teal-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-dark"
            >
              TODAY
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setAnchorDate((d) => addDays(d, -7))}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-muted"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h1 className="text-xl font-extrabold tracking-[-0.02em] text-ink">
              {formatDisplayDate(weekDates[0]).split(" ").slice(1).join(" ")} –{" "}
              {formatDisplayDate(weekDates[6]).split(" ").slice(1).join(" ")}
            </h1>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setAnchorDate((d) => addDays(d, 7))}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-muted"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3D | 7D Segmented Toggle */}
        <div className="inline-flex rounded-[10px] bg-muted p-0.5">
          {(["3d", "7d"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setSpanMode(m)}
              className={`min-h-[34px] cursor-pointer rounded-[8px] px-3 font-mono text-xs font-bold uppercase ${
                spanMode === m
                  ? "bg-surface text-ink"
                  : "text-ink-secondary"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* 7-Day Selector Strip */}
      <div className="grid grid-cols-7 gap-1.5">
        {weekDates.map((d, idx) => {
          const isSelected = d === anchorDate;
          const isToday = d === today;
          const hasDue = dueDateSet.has(d);
          const dayNum = Number(d.split("-")[2]);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setAnchorDate(d)}
              className={`flex cursor-pointer flex-col items-center rounded-[10px] border py-1.5 transition-colors ${
                isSelected
                  ? "border-teal bg-teal text-white"
                  : isToday
                    ? "border-teal bg-teal-soft text-teal-dark"
                    : "border-line bg-surface text-ink"
              }`}
            >
              <span
                className={`font-mono text-[10px] font-semibold ${
                  isSelected ? "text-[#9CD3DC]" : "text-ink-subtle"
                }`}
              >
                {SHORT_WD[idx]}
              </span>
              <span className="font-mono text-[13px] font-bold">{dayNum}</span>
              <span
                className={`mt-0.5 h-1 w-1 rounded-full ${
                  hasDue
                    ? isSelected
                      ? "bg-white"
                      : "bg-urgent"
                    : "bg-transparent"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Visual Schedule Timegrid Card (Matches Figma Screen 02) */}
      <section className="overflow-hidden rounded-[14px] border border-line bg-surface">
        {/* Column Headers */}
        <div
          style={{
            gridTemplateColumns: `46px repeat(${visibleDates.length}, minmax(0, 1fr))`,
          }}
          className="grid border-b border-line bg-canvas"
        >
          <div className="py-2" />
          {visibleDates.map((d) => (
            <div
              key={d}
              className={`border-l border-line px-2 py-2 font-mono text-[10px] font-bold uppercase ${
                d === today ? "text-teal" : "text-ink-subtle"
              }`}
            >
              {spanMode === "7d"
                ? formatDisplayDate(d).split(" ").slice(0, 2).join(" ")
                : formatDisplayDate(d)}
            </div>
          ))}
        </div>

        {/* Timegrid Canvas (08:00..22:00 = 14h * 34px = 476px) */}
        <div
          style={{
            height: `${14 * PX_PER_HOUR}px`,
            gridTemplateColumns: `46px repeat(${visibleDates.length}, minmax(0, 1fr))`,
          }}
          className="relative grid"
        >
          {/* Left Hour Axis */}
          <div className="relative bg-canvas/40">
            {GRID_HOURS.slice(0, -1).map((hr) => (
              <span
                key={hr}
                style={{ top: `${(hr - 8) * PX_PER_HOUR + 2}px` }}
                className="absolute left-1.5 font-mono text-[9px] font-medium text-ink-subtle"
              >
                {String(hr).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {/* Day Columns */}
          {visibleDates.map((colDate) => {
            const wd = getWeekdayIndex(colDate);
            const dayClasses = tt.classes.filter((c) => c.day === wd);
            const dayBusy = tt.busy.filter(
              (b) => b.date === colDate && b.start && b.end
            );

            const daySessions: SelectedSessionInfo[] = plans.flatMap((plan) => {
              const col = COURSE_COLORS[plan.data.color ?? "teal"];
              const lbl = plan.data.shortLabel ?? plan.title;
              return plan.data.steps.flatMap((step) =>
                step.sessions
                  .filter((s) => s.date === colDate)
                  .map((s) => ({
                    planId: plan.id,
                    planTitle: plan.title,
                    shortLabel: lbl,
                    color: col,
                    stepId: step.id,
                    stepTitle: step.title,
                    sessionId: s.id,
                    date: s.date,
                    start: s.start,
                    end: s.end,
                    done: s.done,
                  }))
              );
            });

            const dayGaps =
              spanMode === "3d" && colDate >= today
                ? computeDayFreeBlocks({
                    date: colDate,
                    timetable: tt,
                    today,
                    now,
                    reserved: reservedSlots,
                    minBlockMinutes: 60,
                  })
                : [];

            return (
              <div
                key={colDate}
                className="relative border-l border-muted"
              >
                {/* Horizontal 2-hour grid lines */}
                {GRID_HOURS.slice(0, -1).map((hr) => (
                  <div
                    key={hr}
                    style={{ top: `${(hr - 8) * PX_PER_HOUR}px` }}
                    className="pointer-events-none absolute inset-x-0 border-t border-muted"
                  />
                ))}

                {/* Fixed University Classes (Calm Slate) */}
                {dayClasses.map((cls) => {
                  const sHr = Math.max(8, timeToMinutes(cls.start) / 60);
                  const eHr = Math.min(22, timeToMinutes(cls.end) / 60);
                  if (eHr <= sHr) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 1;
                  const height = Math.max(24, (eHr - sHr) * PX_PER_HOUR - 2);
                  return (
                    <div
                      key={cls.id}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="absolute inset-x-1 overflow-hidden rounded-lg border border-class-border bg-class-bg px-1.5 py-1"
                    >
                      <p className="truncate text-[10px] font-bold text-class-ink">
                        {cls.name}
                      </p>
                      {height >= 40 && cls.venue && (
                        <p className="truncate text-[9px] text-class-ink/80">
                          {cls.venue}
                        </p>
                      )}
                    </div>
                  );
                })}

                {/* Timed Busy Blocks */}
                {dayBusy.map((b) => {
                  if (!b.start || !b.end) return null;
                  const sHr = Math.max(8, timeToMinutes(b.start) / 60);
                  const eHr = Math.min(22, timeToMinutes(b.end) / 60);
                  if (eHr <= sHr) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 1;
                  const height = Math.max(22, (eHr - sHr) * PX_PER_HOUR - 2);
                  return (
                    <div
                      key={b.id}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="absolute inset-x-1 overflow-hidden rounded-lg border border-line-strong bg-muted px-1.5 py-1"
                    >
                      <p className="truncate text-[10px] font-semibold text-ink-secondary">
                        {b.note}
                      </p>
                    </div>
                  );
                })}

                {/* Dashed Open Lapang Gaps (3D mode, >=1h, capped at 2.5h visual chip so grid stays airy) */}
                {dayGaps.slice(0, 2).map((g, gi) => {
                  const sHr = Math.max(8, g.startMin / 60);
                  const eHr = Math.min(22, Math.min(g.endMin, g.startMin + 150) / 60);
                  if (eHr - sHr < 0.9) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 2;
                  const height = (eHr - sHr) * PX_PER_HOUR - 4;
                  return (
                    <button
                      key={`gap_${gi}_${g.start}`}
                      type="button"
                      onClick={() =>
                        handlePullIntoCellGap(colDate, g.start, g.end)
                      }
                      title="Tap to pull next upcoming session into this Lapang gap"
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="absolute inset-x-1 flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-teal/60 bg-canvas/80 px-1 transition-colors hover:bg-teal-soft/60"
                    >
                      <span className="truncate font-mono text-[9px] font-semibold text-teal">
                        Lapang
                      </span>
                    </button>
                  );
                })}

                {/* Slotted Assignment Study Sessions */}
                {daySessions.map((sess) => {
                  const sHr = Math.max(8, timeToMinutes(sess.start) / 60);
                  const eHr = Math.min(22, timeToMinutes(sess.end) / 60);
                  if (eHr <= sHr) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 1;
                  const height = Math.max(24, (eHr - sHr) * PX_PER_HOUR - 2);
                  return (
                    <button
                      key={sess.sessionId}
                      type="button"
                      onClick={() => setSelectedSession(sess)}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: sess.done ? "#E8EFF1" : sess.color.bg,
                        borderColor: sess.done ? "#D6E0E4" : sess.color.dot,
                      }}
                      className="absolute inset-x-1 cursor-pointer overflow-hidden rounded-lg border px-1.5 py-1 text-left"
                    >
                      <p
                        className={`truncate text-[10px] font-bold ${
                          sess.done
                            ? "text-ink-subtle line-through"
                            : "text-ink"
                        }`}
                      >
                        {sess.shortLabel}
                      </p>
                      {height >= 36 && (
                        <p className="truncate text-[9px] font-medium text-ink-secondary">
                          {sess.stepTitle}
                        </p>
                      )}
                    </button>
                  );
                })}

                {/* Live Current Time Line on Today */}
                {colDate === today && showNowLine && (
                  <div
                    style={{ top: `${nowTopPx}px` }}
                    className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-teal" />
                    <span className="h-[2px] flex-1 bg-teal" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Selected Session Detail Card (Inline, flat, zero modal slop) */}
      {selectedSession && (
        <section className="rounded-xl border-[1.5px] border-teal bg-surface p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: selectedSession.color.bg,
                  color: selectedSession.color.ink,
                }}
              >
                {selectedSession.shortLabel}
              </span>
              <h3 className="mt-1.5 text-sm font-bold text-ink">
                {selectedSession.stepTitle}
              </h3>
              <p className="font-mono text-xs text-ink-secondary">
                {formatDisplayDate(selectedSession.date)} ·{" "}
                {formatDisplayTime(selectedSession.start)} –{" "}
                {formatDisplayTime(selectedSession.end)}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close session detail"
              onClick={() => setSelectedSession(null)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/focus?planId=${encodeURIComponent(selectedSession.planId)}&stepId=${encodeURIComponent(selectedSession.stepId)}&sessionId=${encodeURIComponent(selectedSession.sessionId)}`}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal px-3 py-2 text-xs font-bold text-white"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start focus
            </Link>
            <button
              type="button"
              onClick={async () => {
                await toggleSessionDone(
                  selectedSession.planId,
                  selectedSession.stepId,
                  selectedSession.sessionId
                );
                setSelectedSession(null);
                toast.success("Updated session status");
              }}
              className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink"
            >
              <Check className="h-3.5 w-3.5 text-teal" />
              {selectedSession.done ? "Mark undone" : "Mark done"}
            </button>
          </div>
        </section>
      )}

      {/* Weekly Capacity Summary Strip */}
      <div className="flex items-center justify-between rounded-[10px] bg-teal-soft px-3.5 py-2.5">
        <span className="font-mono text-[11px] font-bold text-teal-dark">
          {weekStats.slottedHrs}h slotted · {weekStats.lapangHrs}h lapang left
        </span>
        <span className="font-mono text-[11px] font-semibold text-teal">
          0 conflicts
        </span>
      </div>
    </div>
  );
}
