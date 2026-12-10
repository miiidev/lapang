import { describe, expect, it } from "vitest";
import { exportPlansToIcs, foldIcsLine } from "@/lib/calendar/ics";
import { buildSampleSemester } from "@/lib/storage/sampleData";
import { buildWhatsAppSummary } from "@/lib/whatsappSummary";

describe(".ics RFC 5545 export & WhatsApp summary", () => {
  it("exports CRLF-delimited, 75-octet folded RFC 5545 .ics calendar events", () => {
    const sample = buildSampleSemester("2026-12-10");
    const record = {
      id: sample.plans[0].id,
      title: sample.plans[0].title,
      data: sample.plans[0].data,
      rev: 1,
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
    };

    const ics = exportPlansToIcs([record], "2026-12-10T08:00:00Z");
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTSTART;TZID=Asia/Kuala_Lumpur:20261210T140000");
    expect(ics).toContain("DUE: CSC302 · FYP");

    const encoder = new TextEncoder();
    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }

    const longFolded = foldIcsLine("SUMMARY:" + "A".repeat(140));
    expect(longFolded.split("\r\n").length).toBeGreaterThanOrEqual(2);
  });

  it("formats WhatsApp group progress summary with completion % and footer", () => {
    const sample = buildSampleSemester("2026-12-10");
    const record = {
      id: sample.plans[0].id,
      title: sample.plans[0].title,
      data: sample.plans[0].data,
      rev: 1,
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T00:00:00Z",
    };

    const msg = buildWhatsAppSummary(record, "2026-12-10");
    expect(msg).toContain("*CSC302 FYP Proposal*");
    expect(msg).toContain("Progress: 1/3 steps (33%)");
    expect(msg).toContain("[x] 1.");
    expect(msg).toContain("_Planned with Lapang_");
  });
});
