import { addDays } from "@/lib/dates";
import { indexSessions, IndexedSession } from "@/lib/schedule/sessionIndex";
import { timeToMinutes } from "@/lib/schedule/time";
import { PlanRecord } from "@/lib/schedule/types";

export const MISSED_LOOKBACK_DAYS = 7;

/**
 * Undone sessions that already ended within the last week, newest first.
 * Feeds the guilt-free "Quick check-in" sheet on app open.
 */
export function findMissedSessions(params: {
  plans: PlanRecord[];
  today: string;
  now: string;
}): IndexedSession[] {
  const { plans, today, now } = params;
  const earliest = addDays(today, -MISSED_LOOKBACK_DAYS);
  const nowMin = timeToMinutes(now);

  return indexSessions(plans)
    .filter((s) => !s.done && s.date >= earliest)
    .filter(
      (s) =>
        s.date < today || (s.date === today && timeToMinutes(s.end) <= nowMin),
    )
    .sort((a, b) =>
      a.date === b.date
        ? b.end.localeCompare(a.end)
        : b.date.localeCompare(a.date),
    );
}
