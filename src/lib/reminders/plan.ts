import {
  addDays,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
  toEpochMY,
} from "@/lib/dates";
import { Prefs } from "@/lib/prefs";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { collectReservedSlotsFromPlans } from "@/lib/schedule/multiPlan";
import { rankQuickPicks } from "@/lib/schedule/quickPick";
import { focusUrl, indexSessions } from "@/lib/schedule/sessionIndex";
import { timeToMinutes } from "@/lib/schedule/time";
import { PlanRecord, TimetableData } from "@/lib/schedule/types";

export type ReminderKind = "session" | "gap" | "morning";

export interface PlannedReminder {
  id: string;
  kind: ReminderKind;
  fireAt: number;
  title: string;
  body: string;
  url: string;
}

const MIN_GAP_ALERT_MINUTES = 30;
const MORNING_PLAN_TIME = "08:00";
const MINUTE_MS = 60_000;

/** True when `time` falls inside [start, end), supporting windows that wrap past midnight. */
export function isWithinQuietHours(
  time: string,
  start: string,
  end: string,
): boolean {
  const t = timeToMinutes(time);
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

function formatGapLength(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  return h > 0 ? `${h}h` : `${m}m`;
}

function sessionReminders(
  plans: PlanRecord[],
  lead: number,
): PlannedReminder[] {
  return indexSessions(plans)
    .filter((s) => !s.done)
    .map((s) => {
      const fireAt = toEpochMY(s.date, s.start) - lead * MINUTE_MS;
      return {
        id: `session:${s.sessionId}:${getNowTimeMY(fireAt)}`,
        kind: "session" as const,
        fireAt,
        title: `Starts in ${lead} min · ${s.stepTitle}`,
        body: `${formatDisplayTime(s.start)} – ${formatDisplayTime(s.end)} · ${s.planLabel}`,
        url: focusUrl(s),
      };
    });
}

function gapReminders(params: {
  plans: PlanRecord[];
  timetable: TimetableData;
  nowMs: number;
  lead: number;
}): PlannedReminder[] {
  const { plans, timetable, nowMs, lead } = params;
  const today = getTodayMY(nowMs);
  const now = getNowTimeMY(nowMs);
  const blocks = computeDayFreeBlocks({
    date: today,
    timetable,
    today,
    now,
    reserved: collectReservedSlotsFromPlans(plans),
    minBlockMinutes: MIN_GAP_ALERT_MINUTES,
  });

  return blocks.map((gap) => {
    const best = rankQuickPicks({
      plans,
      minutes: gap.durationMin,
      today,
      now,
    })[0];
    const length = formatGapLength(gap.durationMin);
    return {
      id: `gap:${today}:${gap.start}`,
      kind: "gap" as const,
      fireAt: toEpochMY(today, gap.start) - lead * MINUTE_MS,
      title: `${length} lapang gap at ${formatDisplayTime(gap.start)}`,
      body: best
        ? `Best fit: ${best.stepTitle}. Tap to pull it into the gap.`
        : "Free time between classes — rest or pull work ahead.",
      url: "/?quickPick=1",
    };
  });
}

function morningReminders(
  plans: PlanRecord[],
  nowMs: number,
): PlannedReminder[] {
  const today = getTodayMY(nowMs);
  return [today, addDays(today, 1)].map((date) => {
    const sessions = indexSessions(plans).filter(
      (s) => s.date === date && !s.done,
    );
    const minutes = sessions.reduce(
      (sum, s) => sum + (timeToMinutes(s.end) - timeToMinutes(s.start)),
      0,
    );
    const first = [...sessions].sort((a, b) =>
      a.start.localeCompare(b.start),
    )[0];
    return {
      id: `morning:${date}`,
      kind: "morning" as const,
      fireAt: toEpochMY(date, MORNING_PLAN_TIME),
      title:
        sessions.length > 0
          ? `Today: ${sessions.length} session${sessions.length > 1 ? "s" : ""} · ${formatGapLength(minutes)} planned`
          : "Today: nothing scheduled — your lapang time is yours",
      body: first
        ? `First up at ${formatDisplayTime(first.start)}: ${first.stepTitle}.`
        : "Drop a new brief whenever coursework lands.",
      url: "/",
    };
  });
}

/**
 * Plans every local notification due in (now, now + horizon], honouring the user's
 * lead time and quiet hours. Pure: the caller decides how to deliver them.
 */
export function computeReminders(params: {
  plans: PlanRecord[];
  prefs: Prefs;
  nowMs: number;
  horizonMs: number;
  timetable?: TimetableData;
}): PlannedReminder[] {
  const { plans, prefs, nowMs, horizonMs, timetable } = params;
  const r = prefs.reminders;
  if (!r.enabled) return [];

  const all = [
    ...sessionReminders(plans, r.leadMinutes),
    ...(r.gapAlerts && timetable
      ? gapReminders({ plans, timetable, nowMs, lead: r.leadMinutes })
      : []),
    ...(r.morningPlan ? morningReminders(plans, nowMs) : []),
  ];

  return all
    .filter((x) => x.fireAt > nowMs && x.fireAt <= nowMs + horizonMs)
    .filter(
      (x) =>
        !isWithinQuietHours(getNowTimeMY(x.fireAt), r.quietStart, r.quietEnd),
    )
    .sort((a, b) => a.fireAt - b.fireAt);
}
