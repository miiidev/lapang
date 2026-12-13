"use client";

import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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
import { COURSE_COLORS, pickCourseColor } from "@/lib/courseColors";
import {
  addDays,
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  getWeekdayIndex,
  WeekdayIndex,
} from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import {
  durationHours,
  minutesToTime,
  timeToMinutes,
} from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA } from "@/lib/schedule/types";

const SHORT_WD = ["M", "T", "W", "T", "F", "S", "S"] as const;
const GRID_HOURS = [8, 10, 12, 14, 16, 18, 20, 22] as const;
const PX_PER_HOUR = 34;

/** "7–13 Dec", or "28 Dec – 3 Jan" across months. Keeps the title on one line. */
function formatWeekRange(start: string, end: string): string {
  const [, startDay, startMonth] = formatDisplayDate(start).split(" ");
  const [, endDay, endMonth] = formatDisplayDate(end).split(" ");
  return startMonth === endMonth
    ? `${startDay}–${endDay} ${endMonth}`
    : `${startDay} ${startMonth} – ${endDay} ${endMonth}`;
}

export default function WeekPage() {
  const { timetableEnv, plans, isReady, moveStudySession, moveFixedClass } =
    useLapang();

  const today = getTodayMY();
  const now = getNowTimeMY();

  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [spanMode, setSpanMode] = useState<"3d" | "7d">("3d");
  const [sheetItem, setSheetItem] = useState<ScheduleSheetItem | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const { isEditing, toggleEditing } = useScheduleEditMode();
  const [dragState, setDragState] = useState<{
    kind: "class" | "session";
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    colWidth: number;
    origColIdx: number;
    origDate: string;
    origDay: WeekdayIndex;
    origStartMin: number;
    origEndMin: number;
    deltaCols: number;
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

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;

  const weekMonday = useMemo(() => {
    const wd = getWeekdayIndex(anchorDate);
    return addDays(anchorDate, -wd);
  }, [anchorDate]);

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekMonday, i)),
    [weekMonday]
  );

  const visibleDates = useMemo(() => {
    if (spanMode === "7d") return weekDates;
    return [anchorDate, addDays(anchorDate, 1), addDays(anchorDate, 2)];
  }, [spanMode, weekDates, anchorDate]);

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

  if (!isReady) {
    return (
      <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface" />
    );
  }

  const nowMin = timeToMinutes(now);
  const showNowLine = nowMin >= 8 * 60 && nowMin <= 22 * 60;
  const nowTopPx = ((nowMin - 8 * 60) / 60) * PX_PER_HOUR;

  function beginWeekDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    info: {
      kind: "class" | "session";
      id: string;
      colIdx: number;
      date: string;
      day: WeekdayIndex;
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
    const gridW = gridRef.current?.getBoundingClientRect().width ?? 340;
    const colWidth = Math.max(40, (gridW - 46) / visibleDates.length);

    setDragState({
      kind: info.kind,
      id: info.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      colWidth,
      origColIdx: info.colIdx,
      origDate: info.date,
      origDay: info.day,
      origStartMin: timeToMinutes(info.start),
      origEndMin: timeToMinutes(info.end),
      deltaCols: 0,
      deltaMin: 0,
      moved: false,
      label: info.label,
      planId: info.planId,
      stepId: info.stepId,
      sessionId: info.sessionId,
    });
  }

  function updateWeekDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const rawDx = e.clientX - dragState.startClientX;
    const rawDy = e.clientY - dragState.startClientY;
    const isMoved =
      dragState.moved || Math.abs(rawDx) >= 6 || Math.abs(rawDy) >= 6;
    if (!isMoved) return;

    const rawCols = Math.round(rawDx / dragState.colWidth);
    const minCols = -dragState.origColIdx;
    const maxCols = visibleDates.length - 1 - dragState.origColIdx;
    const clampedCols = Math.max(minCols, Math.min(maxCols, rawCols));

    const rawDeltaMin = Math.round((rawDy / PX_PER_HOUR) * 4) * 15;
    const minDelta = 8 * 60 - dragState.origStartMin;
    const maxDelta = 22 * 60 - dragState.origEndMin;
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, rawDeltaMin));

    if (
      clampedCols !== dragState.deltaCols ||
      clampedDelta !== dragState.deltaMin ||
      !dragState.moved
    ) {
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              deltaCols: clampedCols,
              deltaMin: clampedDelta,
              moved: true,
            }
          : null
      );
    }
  }

  async function finishWeekDrag(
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

    if (!snap.moved || (snap.deltaCols === 0 && snap.deltaMin === 0)) {
      if (!snap.moved) onTap();
      return;
    }

    const targetDate =
      visibleDates[snap.origColIdx + snap.deltaCols] ?? snap.origDate;
    const targetDay = getWeekdayIndex(targetDate);
    const newStart = minutesToTime(snap.origStartMin + snap.deltaMin);
    const newEnd = minutesToTime(snap.origEndMin + snap.deltaMin);
    const oldStart = minutesToTime(snap.origStartMin);
    const oldEnd = minutesToTime(snap.origEndMin);

    if (snap.kind === "class") {
      await moveFixedClass(snap.id, {
        day: targetDay,
        start: newStart,
        end: newEnd,
      });
      toast.success(
        `Moved "${snap.label}" to ${formatDisplayDate(targetDate)} · ${formatDisplayTime(newStart)}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void moveFixedClass(snap.id, {
                day: snap.origDay,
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
        date: targetDate,
        start: newStart,
        end: newEnd,
      });
      toast.success(
        `Moved "${snap.label}" to ${formatDisplayDate(targetDate)} · ${formatDisplayTime(newStart)}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void moveStudySession(planId, stepId, sessionId, {
                date: snap.origDate,
                start: oldStart,
                end: oldEnd,
              });
            },
          },
        }
      );
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
              WEEK SCHEDULE
            </p>
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="pressable cursor-pointer rounded bg-teal-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-dark"
            >
              TODAY
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setAnchorDate((d) => addDays(d, -7))}
              className="pressable inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-muted"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <h1 className="text-xl font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink">
              {formatWeekRange(weekDates[0], weekDates[6])}
            </h1>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setAnchorDate((d) => addDays(d, 7))}
              className="pressable inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-muted"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <EditScheduleButton
            size="sm"
            isEditing={isEditing}
            onToggle={toggleEditing}
          />
          <SlidingSegmented
            value={spanMode}
            onChange={setSpanMode}
            options={[
              { value: "3d", label: "3D" },
              { value: "7d", label: "7D" },
            ]}
          />
        </div>
      </div>

      {isEditing && (
        <EditModeBanner message="Drag blocks across days or times. Moving a class changes it for every week." />
      )}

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
              className={`pressable flex cursor-pointer flex-col items-center rounded-[10px] border py-1.5 ${
                isSelected
                  ? "border-teal bg-teal text-on-brand"
                  : isToday
                    ? "border-teal bg-teal-soft text-teal-dark"
                    : "border-line bg-surface text-ink"
              }`}
            >
              <span
                className={`font-mono text-[10px] font-semibold ${
                  isSelected ? "text-teal-tint" : "text-ink-subtle"
                }`}
              >
                {SHORT_WD[idx]}
              </span>
              <span className="font-mono text-[13px] font-bold">{dayNum}</span>
              <span
                className={`mt-0.5 h-1 w-1 rounded-full ${
                  hasDue
                    ? isSelected
                      ? "bg-surface"
                      : "bg-urgent"
                    : "bg-transparent"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Visual Schedule Timegrid (Every block opens the exact same smooth Vaul bottom sheet as Now!) */}
      <section className="overflow-hidden rounded-[14px] border border-line bg-surface">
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
                d === today ? "text-teal-dark" : "text-ink-subtle"
              }`}
            >
              {spanMode === "7d"
                ? formatDisplayDate(d).split(" ").slice(0, 2).join(" ")
                : formatDisplayDate(d)}
            </div>
          ))}
        </div>

        <div
          ref={gridRef}
          style={{
            height: `${14 * PX_PER_HOUR}px`,
            gridTemplateColumns: `46px repeat(${visibleDates.length}, minmax(0, 1fr))`,
          }}
          className="relative grid"
        >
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

          {visibleDates.map((colDate, colIdx) => {
            const wd = getWeekdayIndex(colDate);
            const cancelledSet = new Set(
              (tt.cancelledClasses ?? [])
                .filter((c) => c.date === colDate)
                .map((c) => c.classId)
            );
            const dayClasses = tt.classes.filter(
              (c) => c.day === wd && !cancelledSet.has(c.id)
            );
            const dayBusy = tt.busy.filter(
              (b) => b.date === colDate && b.start && b.end
            );

            const daySessions = plans.flatMap((plan) => {
              const col = COURSE_COLORS[plan.data.color ?? "teal"];
              const lbl = plan.data.shortLabel ?? plan.title;
              const dueDate = plan.data.deliverables[0]?.due_date ?? null;
              return plan.data.steps.flatMap((step) => {
                const rubric = plan.data.rubric.find(
                  (r) =>
                    step.linked_criterion &&
                    r.criterion.toLowerCase() ===
                      step.linked_criterion.toLowerCase()
                );
                return step.sessions
                  .filter((s) => s.date === colDate)
                  .map((s) => ({
                    planId: plan.id,
                    planTitle: plan.title,
                    shortLabel: lbl,
                    color: col,
                    dueDate,
                    stepId: step.id,
                    stepTitle: step.title,
                    sessionId: s.id,
                    date: s.date,
                    start: s.start,
                    end: s.end,
                    done: s.done,
                    rubricCriterion: step.linked_criterion,
                    rubricWeight: rubric?.weight_percent ?? null,
                    rubricQuote: rubric?.source_quote ?? null,
                  }));
              });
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
              <div key={colDate} className="relative border-l border-muted">
                {GRID_HOURS.slice(0, -1).map((hr) => (
                  <div
                    key={hr}
                    style={{ top: `${(hr - 8) * PX_PER_HOUR}px` }}
                    className="pointer-events-none absolute inset-x-0 border-t border-muted"
                  />
                ))}

                {/* Fixed University Classes (Drag 2D across days/time, tap -> Fixed Class Sheet) */}
                {dayClasses.map((cls) => {
                  const sHr = Math.max(8, timeToMinutes(cls.start) / 60);
                  const eHr = Math.min(22, timeToMinutes(cls.end) / 60);
                  if (eHr <= sHr) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 1;
                  const height = Math.max(24, (eHr - sHr) * PX_PER_HOUR - 2);
                  const col =
                    COURSE_COLORS[cls.color ?? pickCourseColor(cls.name)];
                  const isDragging =
                    dragState?.kind === "class" &&
                    dragState.id === cls.id &&
                    dragState.origColIdx === colIdx &&
                    dragState.moved;
                  const dxPx = isDragging
                    ? dragState.deltaCols * dragState.colWidth
                    : 0;
                  const dyPx = isDragging
                    ? (dragState.deltaMin / 60) * PX_PER_HOUR
                    : 0;
                  const liveStart = isDragging
                    ? minutesToTime(
                        dragState.origStartMin + dragState.deltaMin
                      )
                    : cls.start;

                  const openClassSheet = () =>
                    setSheetItem({
                      kind: "class",
                      classId: cls.id,
                      date: colDate,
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
                        beginWeekDrag(e, {
                          kind: "class",
                          id: cls.id,
                          colIdx,
                          date: colDate,
                          day: wd,
                          start: cls.start,
                          end: cls.end,
                          label: cls.name,
                        })
                      }
                      onPointerMove={updateWeekDrag}
                      onPointerUp={(e) => finishWeekDrag(e, openClassSheet)}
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
                          ? `translate(${dxPx}px, ${dyPx}px) scale(1.03)`
                          : undefined,
                      }}
                      className={`absolute inset-x-1 overflow-hidden rounded-lg border px-1.5 py-1 text-left ${scheduleBlockStateClass(
                        isEditing,
                        isDragging
                      )}`}
                    >
                      <div className="flex items-center gap-1">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: col.dot }}
                        />
                        <p
                          style={{ color: col.ink }}
                          className="truncate text-[10px] font-bold"
                        >
                          {isDragging ? liveStart : cls.name}
                        </p>
                      </div>
                      {height >= 40 && (cls.venue || isDragging) && (
                        <p
                          style={{ color: col.ink }}
                          className="truncate text-[9px] opacity-80"
                        >
                          {isDragging ? cls.name : cls.venue}
                        </p>
                      )}
                    </button>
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

                {/* Dashed Open Lapang Gaps (tappable -> Smart Pull Sheet!) */}
                {dayGaps.slice(0, 2).map((g, gi) => {
                  const sHr = Math.max(8, g.startMin / 60);
                  const eHr = Math.min(
                    22,
                    Math.min(g.endMin, g.startMin + 150) / 60
                  );
                  if (eHr - sHr < 0.9) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 2;
                  const height = (eHr - sHr) * PX_PER_HOUR - 4;
                  return (
                    <button
                      key={`gap_${gi}_${g.start}`}
                      type="button"
                      onClick={() =>
                        setSheetItem({
                          kind: "gap",
                          date: colDate,
                          start: g.start,
                          end: g.end,
                        })
                      }
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className="pressable absolute inset-x-1 flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-teal/60 bg-canvas/80 px-1 hover:bg-teal-soft/60"
                    >
                      <span className="truncate font-mono text-[9px] font-semibold text-teal-dark">
                        Lapang
                      </span>
                    </button>
                  );
                })}

                {/* Slotted Assignment Study Sessions (Drag 2D across days/time, tap -> Session Detail Sheet) */}
                {daySessions.map((sess) => {
                  const sHr = Math.max(8, timeToMinutes(sess.start) / 60);
                  const eHr = Math.min(22, timeToMinutes(sess.end) / 60);
                  if (eHr <= sHr) return null;
                  const top = (sHr - 8) * PX_PER_HOUR + 1;
                  const height = Math.max(24, (eHr - sHr) * PX_PER_HOUR - 2);
                  const isDragging =
                    dragState?.kind === "session" &&
                    dragState.id === sess.sessionId &&
                    dragState.origColIdx === colIdx &&
                    dragState.moved;
                  const dxPx = isDragging
                    ? dragState.deltaCols * dragState.colWidth
                    : 0;
                  const dyPx = isDragging
                    ? (dragState.deltaMin / 60) * PX_PER_HOUR
                    : 0;
                  const liveStart = isDragging
                    ? minutesToTime(
                        dragState.origStartMin + dragState.deltaMin
                      )
                    : sess.start;

                  return (
                    <button
                      key={sess.sessionId}
                      type="button"
                      onClick={() => {
                        if (!isEditing) setSheetItem({ kind: "session", ...sess });
                      }}
                      onPointerDown={(e) =>
                        beginWeekDrag(e, {
                          kind: "session",
                          id: sess.sessionId,
                          colIdx,
                          date: colDate,
                          day: wd,
                          start: sess.start,
                          end: sess.end,
                          label: sess.stepTitle,
                          planId: sess.planId,
                          stepId: sess.stepId,
                          sessionId: sess.sessionId,
                        })
                      }
                      onPointerMove={updateWeekDrag}
                      onPointerUp={(e) =>
                        finishWeekDrag(e, () =>
                          setSheetItem({
                            kind: "session",
                            ...sess,
                          })
                        )
                      }
                      onPointerCancel={() => setDragState(null)}
                      style={{
                        top: `${top}px`,
                        height: `${height}px`,
                        backgroundColor: sess.done ? "var(--bg-muted)" : sess.color.bg,
                        borderColor: isDragging
                          ? "var(--brand-teal)"
                          : sess.done
                            ? "var(--border-line)"
                            : sess.color.dot,
                        transform: isDragging
                          ? `translate(${dxPx}px, ${dyPx}px) scale(1.03)`
                          : undefined,
                      }}
                      className={`absolute inset-x-1 overflow-hidden rounded-lg border px-1.5 py-1 text-left ${scheduleBlockStateClass(
                        isEditing,
                        isDragging
                      )}`}
                    >
                      <p
                        className={`truncate text-[10px] font-bold ${
                          sess.done
                            ? "text-ink-subtle line-through"
                            : "text-ink"
                        }`}
                      >
                        {isDragging ? liveStart : sess.shortLabel}
                      </p>
                      {height >= 36 && (
                        <p className="truncate text-[9px] font-medium text-ink-secondary">
                          {sess.stepTitle}
                        </p>
                      )}
                    </button>
                  );
                })}

                {colDate === today && showNowLine && (
                  <div
                    style={{ top: `${nowTopPx}px` }}
                    className="pointer-events-none absolute right-1 left-0 z-10 flex items-center"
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

      {/* Weekly Capacity Summary Strip */}
      <div className="flex items-center justify-between rounded-[10px] bg-teal-soft px-3.5 py-2.5">
        <span className="font-mono text-[11px] font-bold text-teal-dark">
          {weekStats.slottedHrs}h slotted · {weekStats.lapangHrs}h lapang left
        </span>
        <span className="font-mono text-[11px] font-semibold text-teal-dark">
          0 conflicts
        </span>
      </div>

      {/* Unified Smooth Vaul Bottom Sheet */}
      <ScheduleBottomSheet item={sheetItem} onClose={() => setSheetItem(null)} />
    </div>
  );
}
