import { describe, expect, it } from "vitest";
import { parseTimetableIcs } from "@/lib/timetable/parseIcs";
import {
  parseTimetablePortalInput,
  SAMPLE_PORTAL_PASTE,
} from "@/lib/timetable/parseText";

describe("2-Tier University Timetable Importer", () => {
  it("parses Malaysian portal paste with EN + BM days, 12h, 24h, and military 0900-1100 times", () => {
    const res = parseTimetablePortalInput({ plainText: SAMPLE_PORTAL_PASTE });
    expect(res.source).toBe("deterministic");
    expect(res.classes).toHaveLength(5);

    // Selasa -> Tuesday (1)
    const tue = res.classes.find((c) => c.day === 1);
    expect(tue?.start).toBe("10:00");
    expect(tue?.end).toBe("12:00");
    expect(tue?.venue).toBe("Lecture Hall A");

    // Thursday military 0900 - 1100 -> 09:00..11:00
    const thu = res.classes.find((c) => c.day === 3);
    expect(thu?.start).toBe("09:00");
    expect(thu?.end).toBe("11:00");

    // Jumaat -> Friday (4)
    const friClasses = res.classes.filter((c) => c.day === 4);
    expect(friClasses).toHaveLength(2);
    expect(friClasses[1].start).toBe("14:30");
    expect(friClasses[1].end).toBe("16:30");
  });

  it("parses HTML matrix grid tables with colspan durations", () => {
    const html = `
      <table>
        <tr><th>Day</th><th>08:00 - 09:00</th><th>09:00 - 10:00</th><th>10:00 - 11:00</th><th>11:00 - 12:00</th></tr>
        <tr><td>Isnin</td><td>-</td><td colspan="2">CSC302 Software Eng (DK2)</td><td>-</td></tr>
        <tr><td>Rabu</td><td colspan="3">STA204 Applied Stats Lab</td><td>-</td></tr>
      </table>
    `;
    const res = parseTimetablePortalInput({ plainText: "", htmlText: html });
    expect(res.classes).toHaveLength(2);
    expect(res.classes[0]).toMatchObject({
      day: 0,
      start: "09:00",
      end: "11:00",
    });
    expect(res.classes[1]).toMatchObject({
      day: 2,
      start: "08:00",
      end: "11:00",
    });
  });

  it("flags overlapping classes as confidence='review' with warning", () => {
    const clashText = `
      CSC302 Group A | Mon | 10:00 - 12:00 | DK1
      STA204 Group B | Mon | 11:00 - 13:00 | DK2
    `;
    const res = parseTimetablePortalInput({ plainText: clashText });
    expect(res.classes.every((c) => c.confidence === "review")).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it("collapses recurring weekly VEVENTs in .ics files cleanly", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "SUMMARY:CSC302 Software Engineering",
      "LOCATION:Lecture Hall B",
      "DTSTART:20261207T090000",
      "DTEND:20261207T110000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=28",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const res = parseTimetableIcs(ics);
    expect(res.classes).toHaveLength(2);
    expect(res.classes[0]).toMatchObject({
      day: 0,
      start: "09:00",
      end: "11:00",
      venue: "Lecture Hall B",
    });
    expect(res.classes[1]).toMatchObject({
      day: 3,
      start: "09:00",
      end: "11:00",
    });
  });
});
