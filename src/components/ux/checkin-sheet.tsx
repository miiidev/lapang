"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { CourseChip, SheetFrame } from "@/components/ux/sheet-frame";
import { useLatchedWhileOpen } from "@/lib/hooks/use-latched-while-open";
import { COURSE_COLORS } from "@/lib/courseColors";
import {
  addDays,
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
} from "@/lib/dates";
import { findMissedSessions } from "@/lib/schedule/missed";

type Outcome = "done" | "partly" | "skipped";

const OUTCOMES: Array<{ value: Outcome; label: string }> = [
  { value: "done", label: "Done" },
  { value: "partly", label: "Partly" },
  { value: "skipped", label: "Skipped" },
];
const DISMISS_KEY = "lapang:v1:checkin_dismissed";
const MAX_ITEMS = 4;

function whenLabel(date: string, start: string, today: string): string {
  const day =
    date === today
      ? "Today"
      : date === addDays(today, -1)
        ? "Yesterday"
        : formatDisplayDate(date);
  return `${day} ${formatDisplayTime(start)}`;
}

/**
 * Guilt-free check-in shown once on app open when past sessions have no tick.
 * Done ticks the session; Partly/Skipped get fresh gaps via one reshuffle.
 */
export function CheckinSheet({
  onOpenChange,
}: {
  onOpenChange?: (open: boolean) => void;
}) {
  const { plans, isReady, toggleSessionDone, reshufflePlans } = useLapang();
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<Record<string, Outcome>>({});
  const [busy, setBusy] = useState(false);

  const today = getTodayMY();
  const missed = useMemo(
    () =>
      findMissedSessions({ plans, today, now: getNowTimeMY() }).slice(
        0,
        MAX_ITEMS,
      ),
    [plans, today],
  );
  const signature = missed.map((m) => m.sessionId).join(",");
  // Freeze the list once saving starts and while the sheet closes. Saving
  // ticks sessions done, which shrinks `missed`. Without this, rows vanish
  // mid-save and the sheet unmounts before its close animation can play.
  const shown = useLatchedWhileOpen(missed, open && !busy);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!isReady || !signature || open) return;
    if (window.sessionStorage.getItem(DISMISS_KEY) === signature) return;
    const id = window.setTimeout(() => setOpen(true), 600);
    return () => window.clearTimeout(id);
    // Only re-evaluate when the set of missed sessions changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, signature]);

  function close() {
    window.sessionStorage.setItem(DISMISS_KEY, signature);
    setOpen(false);
  }

  async function save() {
    setBusy(true);
    try {
      const done = shown.filter((m) => choices[m.sessionId] === "done");
      // toggleSessionDone flips state: only flip sessions that are still undone right now
      const stillUndone = new Set(
        findMissedSessions({ plans, today, now: getNowTimeMY() }).map(
          (m) => m.sessionId,
        ),
      );
      for (const m of done) {
        if (stillUndone.has(m.sessionId)) {
          await toggleSessionDone(m.planId, m.stepId, m.sessionId);
        }
      }
      const remaining = shown.length - done.length;
      if (remaining > 0) {
        const res = await reshufflePlans();
        toast.success(
          `${remaining} session${remaining > 1 ? "s" : ""} moved to fresh gaps · ${res.totalScheduledHours}h planned`,
        );
      } else {
        toast.success("Nice — all caught up");
      }
      close();
    } catch (error) {
      console.error("Check-in save failed:", error);
      toast.error("Could not save your check-in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // Stay mounted while the latched list still has rows so the close animation plays.
  if (missed.length === 0 && shown.length === 0) return null;

  return (
    <SheetFrame
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      title="Quick check-in"
      subtitle={`${shown.length} session${shown.length > 1 ? "s" : ""} passed without a tick. How did ${shown.length > 1 ? "they" : "it"} go?`}
    >
      <div className="space-y-3">
        {shown.map((m) => {
          const current = choices[m.sessionId];
          return (
            <div
              key={m.sessionId}
              className="space-y-2.5 rounded-[14px] border border-line bg-surface p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <CourseChip
                  label={m.planLabel}
                  color={COURSE_COLORS[m.planColor]}
                />
                <span className="font-mono text-[11px] text-ink-subtle">
                  {whenLabel(m.date, m.start, today)}
                </span>
              </div>
              <p className="text-[15px] font-bold text-ink">{m.stepTitle}</p>
              <div
                role="radiogroup"
                aria-label={`Outcome for ${m.stepTitle}`}
                className="grid grid-cols-3 gap-1 rounded-[10px] bg-muted p-1"
              >
                {OUTCOMES.map((o) => {
                  const active = current === o.value;
                  const isDone = o.value === "done";
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        setChoices((prev) => ({
                          ...prev,
                          [m.sessionId]: o.value,
                        }))
                      }
                      className={`pressable inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1 rounded-lg text-[13px] font-bold ${
                        active
                          ? isDone
                            ? "bg-teal text-on-brand"
                            : "border border-line-strong bg-surface text-ink"
                          : "text-ink-secondary"
                      }`}
                    >
                      {active && isDone && (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      )}
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div className="flex items-start gap-2.5 rounded-xl bg-teal-soft px-3 py-2.5 text-xs font-medium text-teal-dark">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" />
          Partly done and skipped work gets new gaps before its due date.
          Nothing is lost.
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="pressable min-h-[48px] w-full cursor-pointer rounded-xl bg-teal px-5 text-sm font-bold text-on-brand hover:bg-teal-hover disabled:opacity-50"
        >
          Save &amp; reshuffle
        </button>
        <button
          type="button"
          onClick={close}
          className="w-full cursor-pointer py-1 text-[13px] font-bold text-ink-secondary hover:text-ink"
        >
          Remind me later
        </button>
      </div>
    </SheetFrame>
  );
}
