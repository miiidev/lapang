import { describe, expect, it } from "vitest";
import { computeDayFreeBlocks } from "@/lib/schedule/freeTime";
import { pullNextSessionIntoGap } from "@/lib/schedule/move";
import { reshuffleAllPlans } from "@/lib/schedule/multiPlan";
import { schedulePlan } from "@/lib/schedule/schedule";
import { intervalsOverlap, timeToMinutes } from "@/lib/schedule/time";
import {
  DEFAULT_TIMETABLE_DATA,
  PlanData,
  PlanRecord,
  TimetableData,
} from "@/lib/schedule/types";

function baseTimetable(overrides: Partial<TimetableData> = {}): TimetableData {
  return {
    ...DEFAULT_TIMETABLE_DATA,
    studyWindow: { start: "09:00", end: "21:00" },
    maxHoursPerDay: 4,
    breakMinutes: 15,
    preferredTime: null,
    skipMalaysianHolidays: true,
    classes: [
      {
        id: "c1",
        day: 3, // Thu 2026-12-10
        start: "09:00",
        end: "12:00",
        name: "CSC302 Software Engineering",
      },
    ],
    ...overrides,
  };
}

describe("computeDayFreeBlocks", () => {
  it("subtracts classes, respects `now` on today, and skips Malaysian public holidays", () => {
    const tt = baseTimetable();

    // Today Thu 2026-12-10 at 13:10 -> snaps up to 13:15..21:00
    const blocks = computeDayFreeBlocks({
      date: "2026-12-10",
      timetable: tt,
      today: "2026-12-10",
      now: "13:10",
    });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].start).toBe("13:15");
    expect(blocks[0].end).toBe("21:00");

    // Christmas 2026-12-25 is a Malaysian public holiday -> 0 blocks when skipMalaysianHolidays=true
    const holidayBlocks = computeDayFreeBlocks({
      date: "2026-12-25",
      timetable: tt,
      today: "2026-12-10",
      now: "08:00",
    });
    expect(holidayBlocks).toHaveLength(0);
  });
});

describe("schedulePlan & multiPlan reshuffle", () => {
  it("schedules steps backward from (due_date - bufferDays) with mandatory breaks and zero class overlap", () => {
    const tt = baseTimetable();
    const plan: PlanData = {
      version: 1,
      source: "manual",
      model: null,
      deliverables: [
        {
          id: "d1",
          name: "Proposal",
          due_date: "2026-12-13", // Sun -> bufferDays=1 -> last work day Sat 2026-12-12
          due_time: "17:00",
          due_date_assumed: false,
          date_confirmed: true,
          weight_percent: 30,
        },
      ],
      rubric: [],
      format_requirements: { word_count: null, citation_style: null, other: null },
      warnings: [],
      steps: [
        {
          id: "s1",
          order: 0,
          title: "Research",
          est_hours: 2,
          linked_criterion: null,
          deliverable_id: "d1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
        {
          id: "s2",
          order: 1,
          title: "Write draft",
          est_hours: 3,
          linked_criterion: null,
          deliverable_id: "d1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
      ],
      settings: { bufferDays: 1 },
    };

    const out = schedulePlan({
      planData: plan,
      timetable: tt,
      today: "2026-12-10",
      now: "08:00",
    });

    expect(out.unscheduledHours).toBe(0);
    expect(out.scheduledHours).toBe(5);
    // All sessions must end on or before 2026-12-12 (bufferDays=1 before 2026-12-13)
    const allSessions = out.planData.steps.flatMap((s) => s.sessions);
    expect(allSessions.every((s) => s.date <= "2026-12-12")).toBe(true);

    // Check 15m break between consecutive sessions on the same day
    const satSessions = allSessions
      .filter((s) => s.date === "2026-12-12")
      .sort((a, b) => a.start.localeCompare(b.start));
    expect(satSessions.length).toBeGreaterThanOrEqual(2);
    expect(timeToMinutes(satSessions[1].start) - timeToMinutes(satSessions[0].end)).toBeGreaterThanOrEqual(15);
  });

  it("flags overload unscheduled_hours cleanly when capacity is exceeded", () => {
    const tt = baseTimetable({ maxHoursPerDay: 1 });
    const plan: PlanData = {
      version: 1,
      source: "manual",
      model: null,
      deliverables: [
        {
          id: "d1",
          name: "Tight task",
          due_date: "2026-12-11",
          due_time: "17:00",
          due_date_assumed: false,
          date_confirmed: true,
          weight_percent: null,
        },
      ],
      rubric: [],
      format_requirements: { word_count: null, citation_style: null, other: null },
      warnings: [],
      steps: [
        {
          id: "s1",
          order: 0,
          title: "Big task",
          est_hours: 4,
          linked_criterion: null,
          deliverable_id: "d1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
      ],
      settings: { bufferDays: 0 },
    };

    // 2 days (10 Dec, 11 Dec) * 1h/day = 2h capacity -> 2h unscheduled
    const out = schedulePlan({
      planData: plan,
      timetable: tt,
      today: "2026-12-10",
      now: "08:00",
    });

    expect(out.scheduledHours).toBe(2);
    expect(out.unscheduledHours).toBe(2);
    expect(out.overloadStepTitles).toContain("Big task");
  });

  it("reshuffles multiple plans with zero session collisions and supports + Pull into gap", () => {
    const tt = baseTimetable();
    const mkRecord = (id: string, due: string, hrs: number): PlanRecord => ({
      id,
      title: id,
      rev: 1,
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
      data: {
        version: 1,
        source: "manual",
        model: null,
        deliverables: [
          {
            id: `del_${id}`,
            name: id,
            due_date: due,
            due_time: "17:00",
            due_date_assumed: false,
            date_confirmed: true,
            weight_percent: null,
          },
        ],
        rubric: [],
        format_requirements: { word_count: null, citation_style: null, other: null },
        warnings: [],
        steps: [
          {
            id: `step_${id}`,
            order: 0,
            title: `Work on ${id}`,
            est_hours: hrs,
            linked_criterion: null,
            deliverable_id: `del_${id}`,
            uncertain: false,
            done: false,
            sessions: [],
            unscheduled_hours: 0,
          },
        ],
        settings: { bufferDays: 0 },
      },
    });

    const reshuffled = reshuffleAllPlans({
      plans: [
        mkRecord("planA", "2026-12-12", 3),
        mkRecord("planB", "2026-12-12", 3),
      ],
      timetable: tt,
      today: "2026-12-10",
      now: "08:00",
    });

    expect(reshuffled.totalUnscheduledHours).toBe(0);

    // Assert zero overlap across every session in both plans
    const all = reshuffled.plans.flatMap((p) =>
      p.data.steps.flatMap((s) => s.sessions)
    );
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (all[i].date === all[j].date) {
          expect(
            intervalsOverlap(
              {
                startMin: timeToMinutes(all[i].start),
                endMin: timeToMinutes(all[i].end),
              },
              {
                startMin: timeToMinutes(all[j].start),
                endMin: timeToMinutes(all[j].end),
              }
            )
          ).toBe(false);
        }
      }
    }

    // Today (2026-12-10) should still have free gap after class (12:00..14:00) since backward allocation preferred 11 & 12 Dec
    const pulled = pullNextSessionIntoGap({
      plans: reshuffled.plans,
      timetable: tt,
      gapDate: "2026-12-10",
      gapStart: "13:00",
      gapEnd: "15:00",
      today: "2026-12-10",
      now: "12:30",
    });

    expect(pulled).not.toBeNull();
    expect(pulled?.placedStart).toBe("13:00");
  });
});
