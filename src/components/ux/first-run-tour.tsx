"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { usePrefs } from "@/lib/hooks/use-prefs";
import { updatePrefs } from "@/lib/prefs";

interface TourStep {
  target: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    target: "up-next",
    title: "This is what to do next",
    body: "Lapang always surfaces one session. Start focus, or mark it done when you finish.",
  },
  {
    target: "gap",
    title: "This is a lapang gap",
    body: "Free time between your classes. Tap Pull to move future work here — or drag any session to reschedule it.",
  },
  {
    target: "reshuffle",
    title: "Fell behind? One tap",
    body: "Reshuffle re-plans everything into your real free gaps. No guilt, nothing lost.",
  },
];

const PAD = 6;
const GAP = 14;
const CARD_WIDTH = 330;

type Rect = { top: number; left: number; width: number; height: number };

function findTarget(step: TourStep): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
}

/** Three coach marks on the Now screen. Shown once; replayable from Settings. */
export function FirstRunTour({ enabled }: { enabled: boolean }) {
  const { tourDone } = usePrefs();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const active = enabled && !tourDone;
  const steps = STEPS;
  const step = steps[index];

  const finish = useCallback(() => {
    try {
      updatePrefs({ tourDone: true });
    } catch {
      // Already logged in updatePrefs; the tour simply shows again next time.
    }
    setIndex(0);
  }, []);

  const measure = useCallback(() => {
    if (!step) return;
    const el = findTarget(step);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useLayoutEffect(() => {
    if (!active || !step) return;
    const el = findTarget(step);
    if (!el) {
      // Skip steps whose target isn't on screen (e.g. no free gap today)
      Promise.resolve().then(() =>
        index < steps.length - 1 ? setIndex((i) => i + 1) : finish(),
      );
      return;
    }
    el.scrollIntoView({ block: "center", behavior: "auto" });
    const frame = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(frame);
  }, [active, step, index, steps.length, finish, measure]);

  useEffect(() => {
    if (!active) return;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [active, measure, finish]);

  if (!active || !step || !rect) return null;

  const hole = {
    x: rect.left - PAD,
    y: rect.top - PAD,
    w: rect.width + PAD * 2,
    h: rect.height + PAD * 2,
  };
  const viewportH = window.innerHeight;
  const viewportW = window.innerWidth;
  const below = hole.y + hole.h + GAP + 180 < viewportH;
  const cardLeft = Math.max(12, Math.min(hole.x, viewportW - CARD_WIDTH - 12));
  const cardStyle = below
    ? { top: hole.y + hole.h + GAP, left: cardLeft }
    : { bottom: viewportH - hole.y + GAP, left: cardLeft };
  const isLast = index === steps.length - 1;

  return (
    <div
      className="fixed inset-0 z-[60]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
    >
      <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="lapang-tour-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect
              x={hole.x}
              y={hole.y}
              width={hole.w}
              height={hole.h}
              rx={18}
              fill="black"
            />
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="var(--scrim)"
          mask="url(#lapang-tour-mask)"
        />
        <rect
          x={hole.x}
          y={hole.y}
          width={hole.w}
          height={hole.h}
          rx={18}
          fill="none"
          stroke="var(--brand-teal)"
          strokeWidth={2}
        />
      </svg>

      <div
        className="absolute space-y-2 rounded-2xl border border-line bg-surface p-4"
        style={{
          ...cardStyle,
          width: `min(${CARD_WIDTH}px, calc(100vw - 24px))`,
        }}
      >
        <p className="font-mono text-[10px] font-bold tracking-widest text-teal-dark uppercase">
          Step {index + 1} of {steps.length}
        </p>
        <h2
          id="tour-title"
          className="text-[17px] font-extrabold tracking-[-0.01em] text-ink"
        >
          {step.title}
        </h2>
        <p className="text-[13px] leading-relaxed text-ink-secondary">
          {step.body}
        </p>
        <div className="flex items-center justify-between pt-1.5">
          <div className="flex gap-1.5" aria-hidden="true">
            {steps.map((s, i) => (
              <span
                key={s.target}
                className={`h-1.5 rounded-full ${i === index ? "w-4.5 bg-teal" : "w-1.5 bg-line-strong"}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={finish}
              className="cursor-pointer text-[13px] font-bold text-ink-secondary hover:text-ink"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={() => (isLast ? finish() : setIndex((i) => i + 1))}
              className="pressable min-h-[38px] cursor-pointer rounded-[10px] bg-teal px-4 text-[13px] font-bold text-on-brand hover:bg-teal-hover"
            >
              {isLast ? "Got it" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
