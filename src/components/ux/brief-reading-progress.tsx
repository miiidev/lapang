"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Lock } from "lucide-react";

const STAGES = [
  { label: "Brief checked on your device", at: 0 },
  { label: "Finding deliverables & due dates", at: 1_200 },
  { label: "Reading rubric criteria", at: 3_500 },
  { label: "Estimating hours per step", at: 6_500 },
] as const;

/** Eases towards 92% so the bar never claims to be finished before the reply lands. */
function progressFor(elapsedMs: number): number {
  return Math.round(92 * (1 - Math.exp(-elapsedMs / 4_500)));
}

function SkeletonBar({ width }: { width: string }) {
  return (
    <span className="skeleton block h-2.5 rounded-full" style={{ width }} />
  );
}

/**
 * Named progress while /api/plan reads the brief, plus the review layout as
 * skeletons. Stage timing is indicative: the request is a single round trip.
 */
export function BriefReadingProgress({ sourceLabel }: { sourceLabel: string }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Date.now() - started), 250);
    return () => window.clearInterval(id);
  }, []);

  const progress = progressFor(elapsed);
  const activeIndex = STAGES.reduce(
    (acc, s, i) => (elapsed >= s.at ? i : acc),
    0,
  );

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="space-y-3 rounded-[14px] border border-line bg-surface p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-xs font-semibold text-ink-secondary">
            {sourceLabel}
          </span>
          <span className="font-mono text-xs font-bold text-teal-dark">
            {progress}%
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="Reading brief"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-teal transition-transform duration-300"
            style={{ transform: `scaleX(${progress / 100})` }}
          />
        </div>
        <ol className="space-y-2">
          {STAGES.map((stage, i) => {
            const state =
              i < activeIndex
                ? "done"
                : i === activeIndex
                  ? "active"
                  : "pending";
            return (
              <li
                key={stage.label}
                className="flex items-center gap-2.5 text-[13px]"
              >
                {state === "done" ? (
                  <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-teal-dark" />
                ) : state === "active" ? (
                  <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 border-teal">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-teal" />
                  </span>
                ) : (
                  <span className="h-[18px] w-[18px] shrink-0 rounded-full border-[1.5px] border-dashed border-line-strong" />
                )}
                <span
                  className={
                    state === "active"
                      ? "font-bold text-teal-dark"
                      : state === "done"
                        ? "font-medium text-ink"
                        : "font-medium text-ink-subtle"
                  }
                >
                  {stage.label}
                  {state === "active" ? "…" : ""}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <p className="font-mono text-[11px] font-bold tracking-widest text-ink-subtle uppercase">
        Due dates
      </p>
      <div className="space-y-2.5 rounded-[14px] border border-line bg-surface p-3.5">
        <SkeletonBar width="55%" />
        <SkeletonBar width="35%" />
        <SkeletonBar width="75%" />
      </div>
      <p className="font-mono text-[11px] font-bold tracking-widest text-ink-subtle uppercase">
        Rubric
      </p>
      <div className="space-y-2.5 rounded-[14px] border border-line bg-surface p-3.5">
        {["70%", "55%", "62%"].map((w) => (
          <div key={w} className="flex items-center gap-2.5">
            <span className="skeleton block h-4 w-9 rounded-md" />
            <SkeletonBar width={w} />
          </div>
        ))}
      </div>
      <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-ink-subtle">
        <Lock className="h-3 w-3" />
        Usually 5–10 seconds · your brief is never stored
      </p>
    </div>
  );
}
