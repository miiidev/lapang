"use client";

import { Check } from "lucide-react";

const OPTION =
  "pressable flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-[14px] border px-4 py-3 text-left disabled:opacity-50";
const PRIMARY = "border-teal bg-teal text-on-brand hover:bg-teal-hover";
const SECONDARY = "border-line bg-surface text-ink hover:bg-muted";

/** Time's-up decision: one clear primary action plus calm alternatives. */
export function FocusFinishPanel({
  onComplete,
  onExtend,
  onReschedule,
  busy,
  headStart = false,
  onDoneForNow,
}: {
  onComplete: () => void;
  onExtend: () => void;
  onReschedule: () => void;
  busy: boolean;
  /** Head-start blocks never tick the planned session; "Done for now" just ends the timer. */
  headStart?: boolean;
  onDoneForNow?: () => void;
}) {
  return (
    <section className="space-y-2.5" aria-label="How far did you get?">
      <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-subtle uppercase">
        How far did you get?
      </h2>

      {headStart && onDoneForNow && (
        <button
          type="button"
          disabled={busy}
          onClick={onDoneForNow}
          className={`${OPTION} ${PRIMARY}`}
        >
          <span className="flex items-center gap-1.5 text-[15px] font-bold">
            <Check className="h-4 w-4 stroke-[2.5]" />
            Done for now
          </span>
          <span className="text-xs font-medium opacity-85">
            Keeps the planned session on your schedule
          </span>
        </button>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={onComplete}
        className={`${OPTION} ${headStart ? SECONDARY : PRIMARY}`}
      >
        <span className="flex items-center gap-1.5 text-[15px] font-bold">
          {!headStart && <Check className="h-4 w-4 stroke-[2.5]" />}
          Step complete
        </span>
        <span className="text-xs font-medium opacity-85">
          {headStart
            ? "Finished the whole step early? Tick it off"
            : "Tick it off and celebrate"}
        </span>
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={onExtend}
        className={`${OPTION} ${SECONDARY}`}
      >
        <span className="text-[15px] font-bold">Need 15 more minutes</span>
        <span className="text-xs font-medium text-ink-secondary">
          Keeps the timer going for another block
        </span>
      </button>

      {!headStart && (
        <button
          type="button"
          disabled={busy}
          onClick={onReschedule}
          className={`${OPTION} ${SECONDARY}`}
        >
          <span className="text-[15px] font-bold">Not finished yet</span>
          <span className="text-xs font-medium text-ink-secondary">
            Reschedule this session into a fresh gap
          </span>
        </button>
      )}
    </section>
  );
}
