"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { COURSE_COLORS } from "@/lib/courseColors";
import { formatDisplayTime, getNowTimeMY, getTodayMY } from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import { durationMinutes } from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA, PlanRecord } from "@/lib/schedule/types";

function resolveFocusTarget(
  plans: PlanRecord[],
  planId: string | null,
  stepId: string | null,
  sessionId: string | null
) {
  for (const plan of plans) {
    if (planId && plan.id !== planId) continue;
    for (const step of plan.data.steps) {
      if (stepId && step.id !== stepId) continue;
      const session =
        step.sessions.find((s) => !sessionId || s.id === sessionId) ??
        step.sessions[0];
      if (session) {
        const rubric = plan.data.rubric.find(
          (r) =>
            step.linked_criterion &&
            r.criterion.toLowerCase() === step.linked_criterion.toLowerCase()
        );
        return { plan, step, session, rubric: rubric ?? plan.data.rubric[0] };
      }
    }
  }
  return null;
}

function FocusSessionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { plans, timetableEnv, toggleSessionDone, isReady } = useLapang();

  const planId = searchParams.get("planId");
  const stepId = searchParams.get("stepId");
  const sessionId = searchParams.get("sessionId");

  const resolved = useMemo(
    () => resolveFocusTarget(plans, planId, stepId, sessionId),
    [plans, planId, stepId, sessionId]
  );

  const initialMinutes = resolved
    ? Math.max(15, durationMinutes(resolved.session.start, resolved.session.end))
    : 45;

  const [targetSeconds, setTargetSeconds] = useState<number>(
    initialMinutes * 60
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    initialMinutes * 60
  );
  const [isRunning, setIsRunning] = useState<boolean>(true);

  useEffect(() => {
    const secs = initialMinutes * 60;
    Promise.resolve().then(() => {
      setTargetSeconds(secs);
      setRemainingSeconds(secs);
    });
  }, [initialMinutes]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          toast.success("Focus block complete!");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const nextGapLabel = useMemo(() => {
    const today = getTodayMY();
    const now = getNowTimeMY();
    const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;
    const gaps = computeDayFreeBlocks({
      date: today,
      timetable: tt,
      today,
      now,
      reserved: collectReservedSlotsFromPlans(plans),
      minBlockMinutes: 30,
    });
    if (gaps.length === 0) return null;
    const g = gaps[0];
    const hrs = Math.floor(g.durationMin / 60);
    const mins = g.durationMin % 60;
    const durStr =
      hrs > 0 && mins > 0 ? `${hrs}h ${mins}m` : hrs > 0 ? `${hrs}h` : `${mins}m`;
    return `Next free: ${formatDisplayTime(g.start)} · ${durStr} lapang gap`;
  }, [plans, timetableEnv]);

  if (!isReady) {
    return <div className="h-80 rounded-2xl border border-line bg-surface" />;
  }

  if (!resolved) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 text-center space-y-3">
        <p className="text-sm font-bold text-ink">No active study session selected</p>
        <Link
          href="/"
          className="inline-flex min-h-[42px] items-center justify-center rounded-[10px] bg-teal px-4 py-2 text-xs font-bold text-white"
        >
          Back to Now
        </Link>
      </div>
    );
  }

  const { plan, step, session, rubric } = resolved;
  const color = COURSE_COLORS[plan.data.color ?? "teal"];
  const label = plan.data.shortLabel ?? plan.title;

  const minsLeft = Math.floor(remainingSeconds / 60);
  const secsLeft = remainingSeconds % 60;
  const clockStr = `${String(minsLeft).padStart(2, "0")}:${String(secsLeft).padStart(2, "0")}`;
  const totalTargetMins = Math.round(targetSeconds / 60);

  // SVG Ring calculation (r = 86, circumference = 540.35)
  const radius = 86;
  const circumference = 2 * Math.PI * radius;
  const progress =
    targetSeconds > 0
      ? Math.max(0, Math.min(1, remainingSeconds / targetSeconds))
      : 0;
  const dashOffset = circumference * (1 - progress);

  async function handleComplete() {
    if (!session.done) {
      await toggleSessionDone(plan.id, step.id, session.id);
    }
    toast.success("Step session marked complete");
    router.push("/");
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="text-xs font-semibold text-ink-secondary hover:text-ink"
        >
          ← Now
        </Link>
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
          style={{ backgroundColor: color.bg, color: color.ink }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: color.dot }}
          />
          {label}
        </span>
      </div>

      {/* Flat Timer Card (Matches Figma Screen 05) */}
      <section className="flex flex-col items-center rounded-[20px] border border-line bg-surface px-6 py-7 text-center">
        <div className="relative flex h-[196px] w-[196px] items-center justify-center">
          <svg
            width="196"
            height="196"
            viewBox="0 0 196 196"
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="98"
              cy="98"
              r={radius}
              fill="none"
              stroke="#E8EFF1"
              strokeWidth="10"
            />
            <circle
              cx="98"
              cy="98"
              r={radius}
              fill="none"
              stroke="#0D7482"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-4xl font-bold tracking-tight text-ink">
              {clockStr}
            </span>
            <span className="mt-1 font-mono text-[11px] font-medium tracking-widest text-ink-subtle uppercase">
              OF {totalTargetMins}:00 BLOCK
            </span>
          </div>
        </div>

        <h1 className="mt-4 text-base leading-snug font-bold text-ink">
          {step.title}
        </h1>
        <p className="mt-1 font-mono text-xs font-medium text-ink-secondary">
          Scheduled {formatDisplayTime(session.start)} –{" "}
          {formatDisplayTime(session.end)}
        </p>
      </section>

      {/* Rubric Target Anchor Card */}
      {rubric && (
        <section className="rounded-[14px] border border-line-strong bg-teal-soft p-4 space-y-1.5">
          <p className="font-mono text-[10px] font-bold tracking-widest text-teal-dark uppercase">
            RUBRIC TARGET
            {rubric.weight_percent !== null
              ? ` · ${rubric.weight_percent}%`
              : ""}{" "}
            · {rubric.criterion}
          </p>
          {rubric.source_quote && (
            <p className="text-[13px] leading-relaxed font-medium text-ink">
              “{rubric.source_quote}”
            </p>
          )}
        </section>
      )}

      {/* Controls */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setIsRunning((r) => !r)}
          className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-hover"
        >
          {isRunning ? (
            <>
              <Pause className="h-4 w-4" />
              Pause session
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" />
              Resume session
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setTargetSeconds((t) => t + 15 * 60);
            setRemainingSeconds((r) => r + 15 * 60);
            toast.info("Added 15 minutes to focus block");
          }}
          className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-3 font-mono text-sm font-bold text-ink hover:bg-muted"
        >
          +15m
        </button>
      </div>

      <button
        type="button"
        onClick={handleComplete}
        className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-teal hover:bg-teal-soft"
      >
        <Check className="h-4 w-4" />
        Mark step complete
      </button>

      {nextGapLabel && (
        <p className="text-center font-mono text-xs text-ink-subtle">
          {nextGapLabel}
        </p>
      )}
    </div>
  );
}

export default function FocusPage() {
  return (
    <Suspense
      fallback={<div className="h-80 rounded-2xl border border-line bg-surface" />}
    >
      <FocusSessionContent />
    </Suspense>
  );
}
