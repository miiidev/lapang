import { describe, expect, it } from "vitest";
import { migrateLocalDataToCloud } from "@/lib/auth";
import { extractCourseCode, pickCourseColor } from "@/lib/courseColors";
import {
  addDays,
  diffDays,
  formatDisplayDate,
  formatDisplayTime,
  getTodayMY,
  getWeekdayIndex,
  isValidDateStr,
  isValidTimeStr,
} from "@/lib/dates";
import { DEFAULT_TIMETABLE_DATA, PlanData } from "@/lib/schedule/types";
import {
  exportBackup,
  getBackupFilename,
  importBackup,
} from "@/lib/storage/backup";
import {
  createMemoryDriver,
  LocalStorageRepository,
} from "@/lib/storage/localRepo";
import { loadSampleSemesterIntoRepo } from "@/lib/storage/sampleData";
import { PlanLimitError, RevisionConflictError } from "@/lib/storage/types";

function makeMinimalPlan(title: string): PlanData {
  return {
    version: 1,
    source: "manual",
    model: null,
    deliverables: [
      {
        id: "del-1",
        name: title,
        due_date: "2026-12-18",
        due_time: "17:00",
        due_date_assumed: false,
        date_confirmed: true,
        weight_percent: 30,
      },
    ],
    rubric: [],
    format_requirements: {
      word_count: null,
      citation_style: null,
      other: null,
    },
    warnings: [],
    steps: [
      {
        id: "step-1",
        order: 0,
        title: "Write draft",
        est_hours: 2,
        linked_criterion: null,
        deliverable_id: "del-1",
        uncertain: false,
        done: false,
        sessions: [],
        unscheduled_hours: 0,
      },
    ],
    settings: { bufferDays: 1 },
  };
}

describe("dates (Asia/Kuala_Lumpur plain strings)", () => {
  it("validates calendar dates and 24-hour times strictly", () => {
    expect(isValidDateStr("2026-12-10")).toBe(true);
    expect(isValidDateStr("2026-02-29")).toBe(false);
    expect(isValidTimeStr("00:00")).toBe(true);
    expect(isValidTimeStr("23:59")).toBe(true);
    expect(isValidTimeStr("24:00")).toBe(false);
  });

  it("computes addDays, diffDays, weekday, and display strings accurately", () => {
    expect(addDays("2026-12-10", 8)).toBe("2026-12-18");
    expect(diffDays("2026-12-10", "2026-12-18")).toBe(8);
    expect(getWeekdayIndex("2026-12-10")).toBe(3); // Thursday = 3
    expect(formatDisplayDate("2026-12-18")).toBe("Fri 18 Dec");
    expect(formatDisplayTime("14:00")).toBe("2:00 PM");
    expect(formatDisplayTime("00:15")).toBe("12:15 AM");
  });

  it("resolves Kuala Lumpur date across UTC midnight boundary", () => {
    // 2026-12-09T20:00:00Z is 2026-12-10 04:00 in Asia/Kuala_Lumpur (UTC+8)
    const utcMs = Date.parse("2026-12-09T20:00:00Z");
    expect(getTodayMY(utcMs)).toBe("2026-12-10");
  });
});

describe("courseColors", () => {
  it("groups lectures and labs under the same course code color", () => {
    expect(extractCourseCode("CSC 302 Software Engineering")).toBe("CSC302");
    expect(extractCourseCode("csc302 - Lab 2")).toBe("CSC302");
    expect(pickCourseColor("CSC 302 Lecture")).toBe(
      pickCourseColor("CSC302 Lab 3")
    );
  });
});

describe("LocalStorageRepository & cloud migration readiness", () => {
  it("persists timetable with optimistic revision checks", async () => {
    const repo = new LocalStorageRepository({ driver: createMemoryDriver() });
    expect(await repo.getTimetable()).toBeNull();

    const first = await repo.saveTimetable(DEFAULT_TIMETABLE_DATA);
    expect(first.rev).toBe(1);

    const second = await repo.saveTimetable(
      { ...DEFAULT_TIMETABLE_DATA, maxHoursPerDay: 5 },
      { expectedRev: 1 }
    );
    expect(second.rev).toBe(2);
    expect(second.data.maxHoursPerDay).toBe(5);

    await expect(
      repo.saveTimetable(DEFAULT_TIMETABLE_DATA, { expectedRev: 1 })
    ).rejects.toBeInstanceOf(RevisionConflictError);
  });

  it("enforces the 20-plan cap matching the Postgres trigger", async () => {
    const repo = new LocalStorageRepository({ driver: createMemoryDriver() });
    for (let i = 0; i < 20; i++) {
      await repo.createPlan({
        id: `p-${i}`,
        title: `Plan ${i}`,
        data: makeMinimalPlan(`Plan ${i}`),
      });
    }
    await expect(
      repo.createPlan({
        title: "Plan 21",
        data: makeMinimalPlan("Plan 21"),
      })
    ).rejects.toBeInstanceOf(PlanLimitError);
  });

  it("exports and imports validated lapang-backup JSON cleanly", async () => {
    const sourceRepo = new LocalStorageRepository({
      driver: createMemoryDriver(),
    });
    await loadSampleSemesterIntoRepo(sourceRepo, "2026-12-10");

    const backup = await exportBackup(sourceRepo, "2026-12-10T10:00:00.000Z");
    expect(getBackupFilename("2026-12-10")).toBe(
      "lapang-backup-2026-12-10.json"
    );
    expect(backup.plans.length).toBe(2);

    const targetRepo = new LocalStorageRepository({
      driver: createMemoryDriver(),
    });
    const res = await importBackup(targetRepo, JSON.stringify(backup));
    expect(res).toEqual({ restoredPlans: 2, hasTimetable: true });
    expect((await targetRepo.listPlans()).length).toBe(2);
  });

  it("migrates local data cleanly into a cloud repository adapter", async () => {
    const localRepo = new LocalStorageRepository({
      driver: createMemoryDriver(),
    });
    const simulatedCloudRepo = new LocalStorageRepository({
      driver: createMemoryDriver(),
    });

    await loadSampleSemesterIntoRepo(localRepo, "2026-12-10");
    const migrated = await migrateLocalDataToCloud(
      localRepo,
      simulatedCloudRepo
    );

    expect(migrated).toEqual({ migratedPlans: 2, migratedTimetable: true });
    expect((await simulatedCloudRepo.listPlans()).length).toBe(2);

    // Running migration twice is idempotent
    const secondPass = await migrateLocalDataToCloud(
      localRepo,
      simulatedCloudRepo
    );
    expect(secondPass).toEqual({ migratedPlans: 0, migratedTimetable: false });
  });
});
