"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { FocusFinishPanel } from "@/components/ux/focus-finish-panel";
import { FocusToggles } from "@/components/ux/focus-toggles";
import { useDocumentTitle } from "@/lib/hooks/use-document-title";
import { usePrefs } from "@/lib/hooks/use-prefs";
import { useWakeLock } from "@/lib/hooks/use-wake-lock";
import { COURSE_COLORS } from "@/lib/courseColors";
import { formatDisplayTime, getNowTimeMY, getTodayMY } from "@/lib/dates";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import { durationMinutes } from "@/lib/schedule/time";
import { DEFAULT_TIMETABLE_DATA, PlanRecord } from "@/lib/schedule/types";

const TIMER_STORAGE_KEY = "lapang:v1:focus_timer";
const FINISH_VIBRATION_MS = [220, 120, 220, 120, 420];

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface PersistedTimerState {
  sessionId: string;
  targetSeconds: number;
  endAtMs: number | null;
  pausedRemainingSeconds: number | null;
}

function readPersistedTimer(sessionId: string): PersistedTimerState | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(TIMER_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersistedTimerState;
    return parsed.sessionId === sessionId ? parsed : null;
  } catch {
    return null;
  }
}

function writePersistedTimer(state: PersistedTimerState | null) {
  if (typeof window === "undefined") return;
  if (!state) {
    window.sessionStorage.removeItem(TIMER_STORAGE_KEY);
  } else {
    window.sessionStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  }
}

function playGentleChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25]; // Calm C5 -> E5 interval
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  } catch {
    // Ignore autoplay restrictions cleanly
  }
}

function resolveFocusTarget(
  plans: PlanRecord[],
  planId: string | null,
  stepId: string | null,
  sessionId: string | null,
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
            r.criterion.toLowerCase() === step.linked_criterion.toLowerCase(),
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
  const { plans, timetableEnv, toggleSessionDone, reshufflePlans, isReady } =
    useLapang();
  const { focus: focusPrefs } = usePrefs();
  const chimeEnabled = focusPrefs.chime;
  const vibrateEnabled = focusPrefs.vibrate;
  const [isFinishing, setIsFinishing] = useState<boolean>(false);

  const planId = searchParams.get("planId");
  const stepId = searchParams.get("stepId");
  const sessionId = searchParams.get("sessionId");

  const resolved = useMemo(
    () => resolveFocusTarget(plans, planId, stepId, sessionId),
    [plans, planId, stepId, sessionId],
  );

  // ?minutes= comes from the "I have time" head start (a shorter block than planned)
  const minutesParam = Number(searchParams.get("minutes"));
  const headStartMinutes =
    Number.isInteger(minutesParam) && minutesParam >= 5 && minutesParam <= 240
      ? minutesParam
      : null;
  // A head start keeps its own timer so the planned session's timer stays untouched
  const activeSessionId = `${resolved?.session.id ?? "default"}${
    headStartMinutes ? `:headstart:${headStartMinutes}` : ""
  }`;
  const initialMinutes =
    headStartMinutes ??
    (resolved
      ? Math.max(
          15,
          durationMinutes(resolved.session.start, resolved.session.end),
        )
      : 45);

  const [targetSeconds, setTargetSeconds] = useState<number>(
    initialMinutes * 60,
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    initialMinutes * 60,
  );
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [justExtended, setJustExtended] = useState<boolean>(false);
  const endAtMsRef = useRef<number | null>(null);
  const chimedRef = useRef<boolean>(false);

  // Hydrate or initialize persisted timer when activeSessionId changes (survives tab switches & phone lock!)
  useEffect(() => {
    const defaultSecs = initialMinutes * 60;
    const saved = readPersistedTimer(activeSessionId);

    Promise.resolve().then(() => {
      if (saved) {
        setTargetSeconds(saved.targetSeconds);
        if (saved.endAtMs !== null) {
          const left = Math.max(
            0,
            Math.ceil((saved.endAtMs - Date.now()) / 1000),
          );
          endAtMsRef.current = left > 0 ? saved.endAtMs : null;
          setRemainingSeconds(left);
          setIsRunning(left > 0);
          chimedRef.current = left === 0;
        } else {
          const left = saved.pausedRemainingSeconds ?? saved.targetSeconds;
          endAtMsRef.current = null;
          setRemainingSeconds(left);
          setIsRunning(false);
          chimedRef.current = left === 0;
        }
      } else {
        const nextEnd = Date.now() + defaultSecs * 1000;
        endAtMsRef.current = nextEnd;
        chimedRef.current = false;
        setTargetSeconds(defaultSecs);
        setRemainingSeconds(defaultSecs);
        setIsRunning(true);
        writePersistedTimer({
          sessionId: activeSessionId,
          targetSeconds: defaultSecs,
          endAtMs: nextEnd,
          pausedRemainingSeconds: null,
        });
      }
    });
  }, [activeSessionId, initialMinutes]);

  // Timestamp-accurate 500ms tick (immune to mobile background tab throttling!)
  useEffect(() => {
    if (!isRunning) return;
    if (!endAtMsRef.current) {
      endAtMsRef.current = Date.now() + remainingSeconds * 1000;
    }
    const timer = window.setInterval(() => {
      if (!endAtMsRef.current) return;
      const left = Math.max(
        0,
        Math.ceil((endAtMsRef.current - Date.now()) / 1000),
      );
      setRemainingSeconds(left);
      if (left <= 0) {
        endAtMsRef.current = null;
        setIsRunning(false);
        writePersistedTimer({
          sessionId: activeSessionId,
          targetSeconds,
          endAtMs: null,
          pausedRemainingSeconds: 0,
        });
        if (!chimedRef.current) {
          chimedRef.current = true;
          if (chimeEnabled) playGentleChime();
          if (vibrateEnabled && "vibrate" in navigator) {
            navigator.vibrate(FINISH_VIBRATION_MS);
          }
        }
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [
    isRunning,
    activeSessionId,
    targetSeconds,
    remainingSeconds,
    chimeEnabled,
    vibrateEnabled,
  ]);

  useWakeLock(focusPrefs.wakeLock && isRunning);
  useDocumentTitle(
    resolved
      ? `${remainingSeconds === 0 ? "✓" : isRunning ? "▶" : "❚❚"} ${formatClock(remainingSeconds)} · ${resolved.step.title}`
      : null,
  );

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
      hrs > 0 && mins > 0
        ? `${hrs}h ${mins}m`
        : hrs > 0
          ? `${hrs}h`
          : `${mins}m`;
    return `Next free: ${formatDisplayTime(g.start)} · ${durStr} lapang gap`;
  }, [plans, timetableEnv]);

  if (!isReady) {
    return (
      <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface" />
    );
  }

  if (!resolved) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 text-center space-y-3">
        <p className="text-sm font-bold text-ink">
          No active study session selected
        </p>
        <Link
          href="/"
          className="pressable inline-flex min-h-[42px] items-center justify-center rounded-[10px] bg-teal px-4 py-2 text-xs font-bold text-on-brand"
        >
          Back to Now
        </Link>
      </div>
    );
  }

  const { plan, step, session, rubric } = resolved;
  const color = COURSE_COLORS[plan.data.color ?? "teal"];
  const label = plan.data.shortLabel ?? plan.title;

  const isBlockFinished = remainingSeconds === 0;
  const clockStr = formatClock(remainingSeconds);
  const totalTargetMins = Math.round(targetSeconds / 60);

  const radius = 86;
  const circumference = 2 * Math.PI * radius;
  const progress =
    targetSeconds > 0
      ? Math.max(0, Math.min(1, remainingSeconds / targetSeconds))
      : 0;
  const dashOffset = circumference * (1 - progress);

  function handleTogglePause() {
    if (isRunning) {
      endAtMsRef.current = null;
      setIsRunning(false);
      writePersistedTimer({
        sessionId: activeSessionId,
        targetSeconds,
        endAtMs: null,
        pausedRemainingSeconds: remainingSeconds,
      });
    } else {
      const nextEnd = Date.now() + remainingSeconds * 1000;
      endAtMsRef.current = nextEnd;
      setIsRunning(true);
      writePersistedTimer({
        sessionId: activeSessionId,
        targetSeconds,
        endAtMs: nextEnd,
        pausedRemainingSeconds: null,
      });
    }
  }

  function handleExtend15m() {
    const nextTarget = targetSeconds + 15 * 60;
    const nextRem = remainingSeconds + 15 * 60;
    const nextEnd = Date.now() + nextRem * 1000;
    endAtMsRef.current = nextEnd;
    chimedRef.current = false;
    setTargetSeconds(nextTarget);
    setRemainingSeconds(nextRem);
    setIsRunning(true);
    writePersistedTimer({
      sessionId: activeSessionId,
      targetSeconds: nextTarget,
      endAtMs: nextEnd,
      pausedRemainingSeconds: null,
    });
    setJustExtended(true);
    window.setTimeout(() => setJustExtended(false), 1800);
  }

  async function handleComplete() {
    writePersistedTimer(null);
    if (!session.done) {
      await toggleSessionDone(plan.id, step.id, session.id);
    }
    toast.success(`"${step.title}" marked complete`, {
      action: {
        label: "Undo",
        onClick: () => {
          void toggleSessionDone(plan.id, step.id, session.id);
        },
      },
    });
    router.push("/");
  }

  function handleDoneForNow() {
    writePersistedTimer(null);
    toast.success(
      `Nice head start on "${step.title}" — its planned session is still on`,
    );
    router.push("/");
  }

  async function handleReschedule() {
    setIsFinishing(true);
    try {
      writePersistedTimer(null);
      const res = await reshufflePlans();
      toast.success(
        `"${step.title}" moved to a fresh gap · ${res.totalScheduledHours}h planned`,
      );
      router.push("/");
    } catch (error) {
      console.error("Reschedule after focus failed:", error);
      toast.error("Could not reschedule. Try Reshuffle on the Now screen.");
    } finally {
      setIsFinishing(false);
    }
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

        <div className="flex items-center gap-2">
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
      </div>

      {/* Flat Timer Card */}
      <section
        className={`flex flex-col items-center rounded-[20px] border px-6 py-7 text-center transition-colors duration-200 ${
          isBlockFinished
            ? "border-[1.5px] border-teal bg-teal-soft"
            : isRunning
              ? "border-line bg-surface"
              : "border-line-strong bg-canvas"
        }`}
      >
        <div className="mb-3 flex items-center gap-2">
          <span
            className={`rounded-md px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase transition-colors duration-200 ${
              isBlockFinished
                ? "bg-teal text-on-brand"
                : isRunning
                  ? "bg-teal-soft text-teal-dark"
                  : "bg-muted text-ink-secondary"
            }`}
          >
            {isBlockFinished
              ? "BLOCK COMPLETE"
              : isRunning
                ? "RUNNING"
                : "PAUSED"}
          </span>
          {justExtended && (
            <span className="rounded-md bg-teal-soft px-2 py-0.5 font-mono text-[10px] font-bold text-teal-dark">
              +15m added
            </span>
          )}
        </div>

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
              stroke="var(--bg-muted)"
              strokeWidth="10"
            />
            <circle
              cx="98"
              cy="98"
              r={radius}
              fill="none"
              stroke={
                isRunning || isBlockFinished
                  ? "var(--brand-teal)"
                  : "var(--border-strong)"
              }
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transition:
                  "stroke-dashoffset 300ms ease-out, stroke 200ms ease-out",
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={`font-mono text-4xl font-bold tracking-tight transition-colors duration-200 ${
                isBlockFinished
                  ? "text-teal-dark"
                  : isRunning
                    ? "text-ink"
                    : "text-ink-subtle"
              }`}
            >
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
          {isBlockFinished
            ? "Ready to tick off this step, or add 15 minutes?"
            : `Scheduled ${formatDisplayTime(session.start)} – ${formatDisplayTime(session.end)}`}
        </p>
      </section>

      {!isBlockFinished && <FocusToggles />}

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

      {isBlockFinished ? (
        <FocusFinishPanel
          busy={isFinishing}
          headStart={headStartMinutes !== null}
          onDoneForNow={handleDoneForNow}
          onComplete={() => void handleComplete()}
          onExtend={handleExtend15m}
          onReschedule={() => void handleReschedule()}
        />
      ) : (
        <>
          {/* Controls */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePause}
              className="pressable inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-bold text-on-brand hover:bg-teal-hover"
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
              onClick={handleExtend15m}
              className="pressable inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border border-line-strong bg-surface px-4 py-3 font-mono text-sm font-bold text-ink hover:bg-muted"
            >
              +15m
            </button>
          </div>

          <button
            type="button"
            onClick={handleComplete}
            className="pressable inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-teal-dark hover:bg-teal-soft"
          >
            <Check className="h-4 w-4" />
            Mark step complete
          </button>
        </>
      )}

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
      fallback={
        <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface" />
      }
    >
      <FocusSessionContent />
    </Suspense>
  );
}
