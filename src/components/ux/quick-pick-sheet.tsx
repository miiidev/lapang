"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { CourseChip, SheetFrame } from "@/components/ux/sheet-frame";
import { useLatchedWhileOpen } from "@/lib/hooks/use-latched-while-open";
import { COURSE_COLORS } from "@/lib/courseColors";
import { formatDisplayDate, getNowTimeMY, getTodayMY } from "@/lib/dates";
import {
  placeAtNow,
  QUICK_PICK_MINUTES,
  QuickPick,
  rankHeadStarts,
  rankQuickPicks,
} from "@/lib/schedule/quickPick";
import { focusUrl } from "@/lib/schedule/sessionIndex";

const MAX_ALTERNATIVES = 2;

function minutesLabel(m: number): string {
  return m >= 60 && m % 60 === 0 ? `${m / 60}h` : `${m}m`;
}

function fitNote(pick: QuickPick, minutes: number): string {
  const spare = minutes - pick.durMin;
  return spare === 0 ? "Fits exactly" : `Leaves ${spare}m spare`;
}

/** "I have X minutes": picks the best-fitting step and slots it in right now. */
export function QuickPickSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { plans, moveStudySession } = useLapang();
  const [minutes, setMinutes] = useState<number>(30);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const livePicks = useMemo(
    () =>
      open
        ? rankQuickPicks({
            plans,
            minutes,
            today: getTodayMY(),
            now: getNowTimeMY(),
          })
        : [],
    [open, plans, minutes],
  );
  const liveHeadStart = useMemo(
    () =>
      open && livePicks.length === 0
        ? rankHeadStarts({
            plans,
            minutes,
            today: getTodayMY(),
            now: getNowTimeMY(),
          })[0]
        : undefined,
    [open, livePicks.length, plans, minutes],
  );
  // Picks are emptied when the sheet closes, and they change once a move is
  // saved. Freeze them while saving and closing, so the sheet doesn't flip to
  // "Nothing left to pick" or a different step during its close animation.
  const live = open && !busy;
  const picks = useLatchedWhileOpen(livePicks, live);
  const headStart = useLatchedWhileOpen(liveHeadStart, live);
  const best = picks.find((p) => p.sessionId === selectedId) ?? picks[0];
  const others = picks.filter((p) => p !== best).slice(0, MAX_ALTERNATIVES);

  async function slotNow(startFocus: boolean) {
    if (!best) return;
    const slot = placeAtNow(getNowTimeMY(), best.durMin);
    if (!slot) {
      toast.info("Too close to midnight — rest up and pick this tomorrow.");
      return;
    }
    const previous = { date: best.date, start: best.start, end: best.end };
    setBusy(true);
    try {
      await moveStudySession(best.planId, best.stepId, best.sessionId, {
        date: getTodayMY(),
        ...slot,
      });
      onOpenChange(false);
      if (startFocus) {
        router.push(focusUrl(best));
        return;
      }
      toast.success(`Moved "${best.stepTitle}" to now`, {
        action: {
          label: "Undo",
          onClick: () =>
            void moveStudySession(
              best.planId,
              best.stepId,
              best.sessionId,
              previous,
            ),
        },
      });
    } catch (error) {
      console.error("Quick pick move failed:", error);
      toast.error("Could not move that session. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetFrame
      open={open}
      onOpenChange={onOpenChange}
      title="How much time do you have?"
      subtitle="We'll pick the step that fits best — no planning needed."
    >
      <div className="space-y-4">
        <div
          role="radiogroup"
          aria-label="Time available"
          className="grid grid-cols-5 gap-2"
        >
          {QUICK_PICK_MINUTES.map((m) => {
            const active = m === minutes;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setMinutes(m);
                  setSelectedId(null);
                }}
                className={`pressable min-h-[44px] cursor-pointer rounded-xl border font-mono text-sm font-bold ${
                  active
                    ? "border-teal bg-teal text-on-brand"
                    : "border-line-strong bg-surface text-ink hover:bg-muted"
                }`}
              >
                {minutesLabel(m)}
              </button>
            );
          })}
        </div>

        {best ? (
          <>
            <p className="font-mono text-[11px] font-bold tracking-widest text-ink-subtle uppercase">
              Best fit for {minutesLabel(minutes)}
            </p>
            <div className="space-y-2 rounded-[14px] border-[1.5px] border-teal bg-teal-soft p-3.5">
              <div className="flex items-center justify-between gap-2">
                <CourseChip
                  label={best.planLabel}
                  color={COURSE_COLORS[best.planColor]}
                />
                <span className="font-mono text-xs font-bold text-teal-dark">
                  {best.durMin}m
                </span>
              </div>
              <p className="text-[15px] font-bold text-ink">{best.stepTitle}</p>
              <p className="font-mono text-[11px] text-ink-secondary">
                Step {best.stepIndex + 1} of {best.stepCount}
                {best.dueDate
                  ? ` · due ${formatDisplayDate(best.dueDate)}`
                  : ""}
              </p>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-dark">
                <Sparkles className="h-3.5 w-3.5 text-teal-dark" />
                {fitNote(best, minutes)} · was {formatDisplayDate(best.date)}
              </p>
            </div>

            {others.map((p) => (
              <button
                key={p.sessionId}
                type="button"
                onClick={() => setSelectedId(p.sessionId)}
                className="pressable flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-3.5 py-3 text-left hover:bg-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {p.stepTitle}
                  </span>
                  <span className="block font-mono text-[11px] text-ink-subtle">
                    {p.planLabel} · {p.durMin}m
                    {p.dueDate ? ` · due ${formatDisplayDate(p.dueDate)}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] font-bold text-teal-dark">
                  Select
                </span>
              </button>
            ))}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void slotNow(true)}
                className="pressable min-h-[48px] w-full cursor-pointer rounded-xl bg-teal px-5 text-sm font-bold text-on-brand hover:bg-teal-hover disabled:opacity-50"
              >
                Start {best.durMin}-min focus
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void slotNow(false)}
                className="pressable min-h-[48px] w-full cursor-pointer rounded-xl border border-line-strong bg-surface px-5 text-sm font-bold text-teal-dark hover:bg-muted disabled:opacity-50"
              >
                Add to today without starting
              </button>
            </div>
          </>
        ) : (
          <HeadStartCard
            pick={headStart}
            minutes={minutes}
            onStart={(p) => {
              onOpenChange(false);
              router.push(`${focusUrl(p)}&minutes=${minutes}`);
            }}
          />
        )}
      </div>
    </SheetFrame>
  );
}

function HeadStartCard({
  pick,
  minutes,
  onStart,
}: {
  pick: QuickPick | undefined;
  minutes: number;
  onStart: (pick: QuickPick) => void;
}) {
  if (!pick) {
    return (
      <div className="rounded-[14px] border border-line bg-canvas p-4 text-center">
        <p className="text-sm font-bold text-ink">Nothing left to pick</p>
        <p className="mt-1 text-xs text-ink-secondary">
          Everything ahead is done — enjoy the break, it&apos;s yours.
        </p>
      </div>
    );
  }
  return (
    <>
      <p className="font-mono text-[11px] font-bold tracking-widest text-ink-subtle uppercase">
        Head start · {minutesLabel(minutes)}
      </p>
      <div className="space-y-2 rounded-[14px] border-[1.5px] border-teal bg-teal-soft p-3.5">
        <div className="flex items-center justify-between gap-2">
          <CourseChip
            label={pick.planLabel}
            color={COURSE_COLORS[pick.planColor]}
          />
          <span className="font-mono text-xs font-bold text-teal-dark">
            {pick.durMin}m planned
          </span>
        </div>
        <p className="text-[15px] font-bold text-ink">{pick.stepTitle}</p>
        <p className="text-xs font-medium text-teal-dark">
          No step fits in {minutesLabel(minutes)}, so get a head start on the
          most urgent one. Its planned session stays on{" "}
          {formatDisplayDate(pick.date)}.
        </p>
      </div>
      <button
        type="button"
        onClick={() => onStart(pick)}
        className="pressable min-h-[48px] w-full cursor-pointer rounded-xl bg-teal px-5 text-sm font-bold text-on-brand hover:bg-teal-hover"
      >
        Start {minutesLabel(minutes)} head start
      </button>
    </>
  );
}
