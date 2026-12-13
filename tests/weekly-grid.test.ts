import { describe, expect, it } from "vitest";
import type { ClassBlock } from "@/lib/schedule/types";
import {
  columnPitchFor,
  computeDragTarget,
  findLapangGaps,
  gridHourRange,
  initialScrollIndex,
  nextClassDate,
  splitCourseLabel,
  visibleGridDays,
} from "@/lib/timetable/weeklyGrid";

function cls(
  id: string,
  day: ClassBlock["day"],
  start: string,
  end: string,
  name = "CSC302 Software Eng",
): ClassBlock {
  return { id, name, day, start, end };
}

describe("visibleGridDays", () => {
  it("shows Mon–Fri when there are no classes", () => {
    expect(visibleGridDays([], false)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("visibleGridDays (scrolling layout)", () => {
  it("always keeps Mon–Fri when viewing, plus used weekend days", () => {
    expect(
      visibleGridDays([cls("a", 2, "08:00", "10:00"), cls("b", 5, "09:00", "11:00")], false),
    ).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("shows the whole week while editing so any day is a drop target", () => {
    expect(visibleGridDays([cls("a", 0, "08:00", "10:00")], true)).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
  });
});

describe("columnPitchFor", () => {
  it("shows 3.5 columns on a phone so the cut-off column hints at scrolling", () => {
    expect(columnPitchFor(329, 5)).toBeCloseTo(94);
  });

  it("never shrinks below the minimum readable width", () => {
    expect(columnPitchFor(200, 5)).toBe(84);
  });

  it("fits all days without scrolling when there is room (desktop)", () => {
    expect(columnPitchFor(700, 5)).toBe(140);
  });
});

describe("initialScrollIndex", () => {
  it("starts on today's column", () => {
    expect(initialScrollIndex([0, 1, 2, 3, 4], 2)).toBe(2);
  });

  it("starts on the next class day when today has no column", () => {
    expect(initialScrollIndex([0, 1, 2, 3, 4], 5)).toBe(0);
    expect(initialScrollIndex([0, 2, 4], 3)).toBe(2);
  });
});

describe("gridHourRange", () => {
  it("defaults to 08–18 for a normal day", () => {
    expect(gridHourRange([cls("a", 0, "09:00", "11:00")])).toEqual({
      startHour: 8,
      endHour: 18,
    });
  });

  it("expands to fit early and late classes", () => {
    expect(
      gridHourRange([
        cls("a", 0, "07:30", "09:00"),
        cls("b", 1, "19:00", "20:15"),
      ]),
    ).toEqual({ startHour: 7, endHour: 21 });
  });
});

describe("splitCourseLabel", () => {
  it("splits a Malaysian course code into prefix, number and title", () => {
    expect(splitCourseLabel("CSC302 Software Engineering")).toEqual({
      prefix: "CSC",
      number: "302",
      title: "Software Engineering",
    });
  });

  it("handles a space between prefix and number", () => {
    expect(splitCourseLabel("MAT 201 - Linear Algebra")).toEqual({
      prefix: "MAT",
      number: "201",
      title: "Linear Algebra",
    });
  });

  it("falls back to the plain name when there is no code", () => {
    expect(splitCourseLabel("Badminton club")).toEqual({
      prefix: "Badminton club",
      number: "",
      title: "",
    });
  });
});

describe("findLapangGaps", () => {
  it("returns free spans of at least 2h between classes and the grid edges", () => {
    const gaps = findLapangGaps(
      [cls("a", 0, "08:00", "10:00"), cls("b", 0, "11:00", "13:00")],
      { startHour: 8, endHour: 18 },
    );
    expect(gaps).toEqual([{ startMin: 13 * 60, endMin: 18 * 60 }]);
  });

  it("merges overlapping classes before looking for gaps", () => {
    const gaps = findLapangGaps(
      [cls("a", 0, "08:00", "12:00"), cls("b", 0, "09:00", "16:30")],
      { startHour: 8, endHour: 18 },
    );
    expect(gaps).toEqual([]);
  });
});

describe("computeDragTarget", () => {
  const base = {
    origDayPos: 1,
    dayCount: 5,
    origStartMin: 10 * 60,
    origEndMin: 12 * 60,
    pxPerHour: 64,
    colWidth: 60,
    range: { startHour: 8, endHour: 18 },
  };

  it("snaps vertical movement to 15 minutes", () => {
    const t = computeDragTarget({ ...base, dx: 0, dy: 35 });
    expect(t).toEqual({ dayPos: 1, deltaMin: 30 });
  });

  it("moves across day columns", () => {
    const t = computeDragTarget({ ...base, dx: 125, dy: 0 });
    expect(t.dayPos).toBe(3);
  });

  it("clamps to the grid's hours and days", () => {
    const t = computeDragTarget({ ...base, dx: -500, dy: -1000 });
    expect(t).toEqual({ dayPos: 0, deltaMin: -120 });
    const t2 = computeDragTarget({ ...base, dx: 900, dy: 2000 });
    expect(t2).toEqual({ dayPos: 4, deltaMin: 360 });
  });
});

describe("nextClassDate", () => {
  // 2026-12-13 is a Sunday (weekday index 6).
  it("returns today when the class is on today's weekday", () => {
    expect(nextClassDate("2026-12-13", 6)).toBe("2026-12-13");
  });

  it("returns the next upcoming date for another weekday", () => {
    expect(nextClassDate("2026-12-13", 0)).toBe("2026-12-14");
    expect(nextClassDate("2026-12-14", 6)).toBe("2026-12-20");
  });
});
