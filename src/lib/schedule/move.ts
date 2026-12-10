import {
  computeDayFreeBlocks,
  computeRemainingDailyCapMinutes,
  MIN_SESSION_MINUTES,
} from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import {
  durationMinutes,
  minutesToTime,
  snapDown15,
  timeToMinutes,
} from "@/lib/schedule/time";
import { PlanRecord, TimetableData } from "@/lib/schedule/types";

export interface PullIntoGapResult {
  updatedPlans: PlanRecord[];
  pulledTitle: string;
  pulledPlanLabel: string;
  placedStart: string;
  placedEnd: string;
}

/**
 * Powers the "+ Pull" button on dashed Lapang free gaps on the Now/Week screens.
 * Finds the earliest future incomplete study session across active plans and moves (or splits)
 * it cleanly into `[gapStart, gapEnd]` on `gapDate` without exceeding daily capacity.
 */
export function pullNextSessionIntoGap(params: {
  plans: PlanRecord[];
  timetable: TimetableData;
  gapDate: string;
  gapStart: string;
  gapEnd: string;
  today: string;
  now: string;
}): PullIntoGapResult | null {
  const { plans, timetable, gapDate, gapStart, gapEnd, today, now } = params;

  const allReserved = collectReservedSlotsFromPlans(plans);
  const remainingCap = computeRemainingDailyCapMinutes({
    date: gapDate,
    timetable,
    reservedSessions: allReserved,
  });

  if (remainingCap < MIN_SESSION_MINUTES) return null;

  // Verify the requested gap is genuinely free
  const freeBlocks = computeDayFreeBlocks({
    date: gapDate,
    timetable,
    today,
    now,
    reserved: allReserved,
  });

  const reqStart = timeToMinutes(gapStart);
  const reqEnd = timeToMinutes(gapEnd);

  const matchingBlock = freeBlocks.find(
    (b) => b.startMin <= reqStart && b.endMin >= reqStart + MIN_SESSION_MINUTES
  );
  if (!matchingBlock) return null;

  const usableStart = Math.max(reqStart, matchingBlock.startMin);
  const usableEnd = Math.min(reqEnd, matchingBlock.endMin);
  const maxFitMin = snapDown15(
    Math.min(usableEnd - usableStart, remainingCap, 120)
  );
  if (maxFitMin < MIN_SESSION_MINUTES) return null;

  // Find candidate future incomplete sessions strictly after usableEnd on gapDate or on > gapDate
  interface Candidate {
    planId: string;
    planLabel: string;
    stepId: string;
    stepTitle: string;
    sessionId: string;
    date: string;
    start: string;
    end: string;
    durMin: number;
  }

  const candidates: Candidate[] = [];
  for (const plan of plans) {
    const label = plan.data.shortLabel ?? plan.title;
    for (const step of plan.data.steps) {
      if (step.done) continue;
      for (const sess of step.sessions) {
        if (sess.done) continue;
        const isLater =
          sess.date > gapDate ||
          (sess.date === gapDate && timeToMinutes(sess.start) >= usableEnd);
        if (!isLater) continue;

        candidates.push({
          planId: plan.id,
          planLabel: label,
          stepId: step.id,
          stepTitle: step.title,
          sessionId: sess.id,
          date: sess.date,
          start: sess.start,
          end: sess.end,
          durMin: durationMinutes(sess.start, sess.end),
        });
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) =>
    a.date === b.date
      ? a.start.localeCompare(b.start)
      : a.date.localeCompare(b.date)
  );

  const chosen = candidates[0];
  const moveMin = Math.min(chosen.durMin, maxFitMin);
  const leftoverMin = chosen.durMin - moveMin;

  // Avoid splitting if leftover would be <30m unless we fit the entire session
  const actualMoveMin =
    leftoverMin > 0 && leftoverMin < MIN_SESSION_MINUTES
      ? moveMin - MIN_SESSION_MINUTES >= MIN_SESSION_MINUTES
        ? moveMin - MIN_SESSION_MINUTES
        : 0
      : moveMin;

  if (actualMoveMin < MIN_SESSION_MINUTES) return null;

  const placedStart = minutesToTime(usableStart);
  const placedEnd = minutesToTime(usableStart + actualMoveMin);
  const remainAfterPull = chosen.durMin - actualMoveMin;

  const updatedPlans = plans.map((plan) => {
    if (plan.id !== chosen.planId) return plan;
    return {
      ...plan,
      data: {
        ...plan.data,
        steps: plan.data.steps.map((step) => {
          if (step.id !== chosen.stepId) return step;
          const nextSessions = step.sessions.flatMap((s) => {
            if (s.id !== chosen.sessionId) return [s];
            if (remainAfterPull <= 0) {
              return [
                {
                  ...s,
                  date: gapDate,
                  start: placedStart,
                  end: placedEnd,
                },
              ];
            }
            // Split: put pulled piece in today's gap and shrink future session
            const origStartMin = timeToMinutes(s.start);
            return [
              {
                id: `${s.id}_pulled`,
                date: gapDate,
                start: placedStart,
                end: placedEnd,
                done: false,
              },
              {
                ...s,
                start: minutesToTime(origStartMin + actualMoveMin),
              },
            ];
          });
          nextSessions.sort((a, b) =>
            a.date === b.date
              ? a.start.localeCompare(b.start)
              : a.date.localeCompare(b.date)
          );
          return { ...step, sessions: nextSessions };
        }),
      },
    };
  });

  return {
    updatedPlans,
    pulledTitle: chosen.stepTitle,
    pulledPlanLabel: chosen.planLabel,
    placedStart,
    placedEnd,
  };
}
