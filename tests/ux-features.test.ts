import { describe, expect, it } from "vitest";
import { toEpochMY } from "@/lib/dates";
import { DEFAULT_PREFS, parsePrefs, Prefs } from "@/lib/prefs";
import { resolveTheme } from "@/lib/theme";
import { findMissedSessions } from "@/lib/schedule/missed";
import {
  placeAtNow,
  rankHeadStarts,
  rankQuickPicks,
} from "@/lib/schedule/quickPick";
import { computeReminders, isWithinQuietHours } from "@/lib/reminders/plan";
import { PlanData, PlanRecord } from "@/lib/schedule/types";

function plan(
  id: string,
  due: string | null,
  sessions: Array<{
    id: string;
    date: string;
    start: string;
    end: string;
    done?: boolean;
    step?: string;
  }>,
): PlanRecord {
  const stepIds = Array.from(new Set(sessions.map((s) => s.step ?? "s1")));
  const data: PlanData = {
    version: 1,
    source: "manual",
    model: null,
    deliverables: [
      {
        id: "d1",
        name: "Report",
        due_date: due,
        due_time: null,
        due_date_assumed: false,
        date_confirmed: true,
        weight_percent: null,
      },
    ],
    rubric: [],
    format_requirements: {
      word_count: null,
      citation_style: null,
      other: null,
    },
    warnings: [],
    steps: stepIds.map((stepId, order) => ({
      id: stepId,
      order,
      title: `Step ${stepId} of ${id}`,
      est_hours: 2,
      linked_criterion: null,
      deliverable_id: null,
      uncertain: false,
      done: false,
      unscheduled_hours: 0,
      sessions: sessions
        .filter((s) => (s.step ?? "s1") === stepId)
        .map((s) => ({
          id: s.id,
          date: s.date,
          start: s.start,
          end: s.end,
          done: s.done ?? false,
        })),
    })),
    settings: { bufferDays: 1 },
    color: "teal",
    shortLabel: id.toUpperCase(),
  };
  return {
    id,
    title: `Plan ${id}`,
    data,
    rev: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("toEpochMY", () => {
  it("converts a Malaysian wall-clock date + time to UTC epoch ms (UTC+8, no DST)", () => {
    expect(new Date(toEpochMY("2026-12-10", "14:00")).toISOString()).toBe(
      "2026-12-10T06:00:00.000Z",
    );
    expect(new Date(toEpochMY("2026-12-10", "07:30")).toISOString()).toBe(
      "2026-12-09T23:30:00.000Z",
    );
  });
});

describe("prefs", () => {
  it("falls back to defaults for missing, corrupt, or invalid stored values", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{not json")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(JSON.stringify({ theme: "neon" }))).toEqual(
      DEFAULT_PREFS,
    );
  });

  it("keeps valid fields and fills the rest from defaults", () => {
    const parsed = parsePrefs(
      JSON.stringify({ theme: "dark", reminders: { leadMinutes: 15 } }),
    );
    expect(parsed.theme).toBe("dark");
    expect(parsed.reminders.leadMinutes).toBe(15);
    expect(parsed.reminders.enabled).toBe(DEFAULT_PREFS.reminders.enabled);
    expect(parsed.focus).toEqual(DEFAULT_PREFS.focus);
  });

  it("defaults to the system theme", () => {
    expect(DEFAULT_PREFS.theme).toBe("system");
  });
});

describe("resolveTheme", () => {
  it("follows the OS only when the preference is system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("rankQuickPicks", () => {
  const plans = [
    plan("bms", "2026-12-19", [
      { id: "b1", date: "2026-12-12", start: "10:00", end: "10:30", step: "a" },
      { id: "b2", date: "2026-12-13", start: "10:00", end: "11:30", step: "b" },
    ]),
    plan("mgt", "2026-12-15", [
      { id: "m1", date: "2026-12-11", start: "16:00", end: "16:25" },
      {
        id: "m2",
        date: "2026-12-10",
        start: "09:00",
        end: "09:30",
        done: true,
      },
    ]),
  ];

  it("only returns incomplete future sessions that fit the time available", () => {
    const picks = rankQuickPicks({
      plans,
      minutes: 30,
      today: "2026-12-10",
      now: "13:45",
    });
    expect(picks.map((p) => p.sessionId)).toEqual(["m1", "b1"]);
  });

  it("prefers the most urgent due date, then the closest fit to the time available", () => {
    const picks = rankQuickPicks({
      plans: [
        plan("x", "2026-12-20", [
          {
            id: "x1",
            date: "2026-12-11",
            start: "10:00",
            end: "10:15",
            step: "a",
          },
          {
            id: "x2",
            date: "2026-12-12",
            start: "10:00",
            end: "10:45",
            step: "b",
          },
        ]),
      ],
      minutes: 45,
      today: "2026-12-10",
      now: "13:45",
    });
    expect(picks[0].sessionId).toBe("x2");
  });

  it("skips sessions already in progress or earlier today", () => {
    const picks = rankQuickPicks({
      plans: [
        plan("y", "2026-12-20", [
          { id: "y1", date: "2026-12-10", start: "13:30", end: "14:00" },
        ]),
      ],
      minutes: 60,
      today: "2026-12-10",
      now: "13:45",
    });
    expect(picks).toEqual([]);
  });
});

describe("rankHeadStarts", () => {
  it("offers longer sessions as a head start, most urgent first", () => {
    const picks = rankHeadStarts({
      plans: [
        plan("late", "2026-12-24", [
          { id: "l1", date: "2026-12-11", start: "10:00", end: "12:00" },
        ]),
        plan("soon", "2026-12-14", [
          {
            id: "s1",
            date: "2026-12-12",
            start: "10:00",
            end: "11:30",
            step: "a",
          },
          {
            id: "s2",
            date: "2026-12-11",
            start: "08:00",
            end: "08:20",
            step: "b",
          },
        ]),
      ],
      minutes: 30,
      today: "2026-12-10",
      now: "13:45",
    });
    expect(picks.map((p) => p.sessionId)).toEqual(["s1", "l1"]);
  });
});

describe("placeAtNow", () => {
  it("rounds the start up to the next 5 minutes and keeps the duration", () => {
    expect(placeAtNow("13:47", 30)).toEqual({ start: "13:50", end: "14:20" });
    expect(placeAtNow("13:50", 25)).toEqual({ start: "13:50", end: "14:15" });
  });

  it("returns null when the block would run past midnight", () => {
    expect(placeAtNow("23:40", 30)).toBeNull();
  });
});

describe("findMissedSessions", () => {
  it("finds undone sessions that already ended, newest first, within 7 days", () => {
    const plans = [
      plan("p", "2026-12-20", [
        {
          id: "today-past",
          date: "2026-12-10",
          start: "09:00",
          end: "10:00",
          step: "a",
        },
        {
          id: "today-future",
          date: "2026-12-10",
          start: "15:00",
          end: "16:00",
          step: "b",
        },
        {
          id: "yesterday",
          date: "2026-12-09",
          start: "20:00",
          end: "21:00",
          step: "c",
        },
        {
          id: "done",
          date: "2026-12-09",
          start: "10:00",
          end: "11:00",
          done: true,
          step: "d",
        },
        {
          id: "old",
          date: "2026-11-30",
          start: "10:00",
          end: "11:00",
          step: "e",
        },
      ]),
    ];
    const missed = findMissedSessions({
      plans,
      today: "2026-12-10",
      now: "13:45",
    });
    expect(missed.map((m) => m.sessionId)).toEqual(["today-past", "yesterday"]);
  });
});

describe("reminders", () => {
  const prefs: Prefs = {
    ...DEFAULT_PREFS,
    reminders: {
      ...DEFAULT_PREFS.reminders,
      enabled: true,
      leadMinutes: 10,
      gapAlerts: false,
      morningPlan: false,
      quietStart: "23:00",
      quietEnd: "07:00",
    },
  };

  it("detects quiet hours that wrap past midnight", () => {
    expect(isWithinQuietHours("23:30", "23:00", "07:00")).toBe(true);
    expect(isWithinQuietHours("06:59", "23:00", "07:00")).toBe(true);
    expect(isWithinQuietHours("07:00", "23:00", "07:00")).toBe(false);
    expect(isWithinQuietHours("12:00", "13:00", "14:00")).toBe(false);
  });

  it("schedules one reminder per upcoming session at start minus lead time", () => {
    const nowMs = toEpochMY("2026-12-10", "13:00");
    const reminders = computeReminders({
      plans: [
        plan("p", "2026-12-20", [
          {
            id: "s-soon",
            date: "2026-12-10",
            start: "14:00",
            end: "15:30",
            step: "a",
          },
          {
            id: "s-done",
            date: "2026-12-10",
            start: "16:00",
            end: "17:00",
            done: true,
            step: "b",
          },
          {
            id: "s-far",
            date: "2026-12-12",
            start: "14:00",
            end: "15:00",
            step: "c",
          },
        ]),
      ],
      prefs,
      nowMs,
      horizonMs: 24 * 60 * 60 * 1000,
    });
    expect(reminders).toHaveLength(1);
    expect(reminders[0].id).toBe("session:s-soon:13:50");
    expect(reminders[0].fireAt).toBe(toEpochMY("2026-12-10", "13:50"));
    expect(reminders[0].url).toContain("/focus?");
    expect(reminders[0].title).toContain("Starts in 10 min");
  });

  it("drops reminders that would fire during quiet hours or that are already past", () => {
    const nowMs = toEpochMY("2026-12-10", "13:55");
    const reminders = computeReminders({
      plans: [
        plan("p", "2026-12-20", [
          {
            id: "past-lead",
            date: "2026-12-10",
            start: "14:00",
            end: "15:00",
            step: "a",
          },
          {
            id: "late",
            date: "2026-12-10",
            start: "23:30",
            end: "23:59",
            step: "b",
          },
        ]),
      ],
      prefs,
      nowMs,
      horizonMs: 24 * 60 * 60 * 1000,
    });
    expect(reminders).toEqual([]);
  });

  it("returns nothing when reminders are switched off", () => {
    const reminders = computeReminders({
      plans: [
        plan("p", "2026-12-20", [
          { id: "s", date: "2026-12-10", start: "14:00", end: "15:00" },
        ]),
      ],
      prefs: { ...prefs, reminders: { ...prefs.reminders, enabled: false } },
      nowMs: toEpochMY("2026-12-10", "13:00"),
      horizonMs: 24 * 60 * 60 * 1000,
    });
    expect(reminders).toEqual([]);
  });
});
