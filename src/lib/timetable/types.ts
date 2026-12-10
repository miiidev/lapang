import { CourseColorKey } from "@/lib/courseColors";
import { WeekdayIndex } from "@/lib/dates";

export interface ParsedTimetableClass {
  id: string;
  code?: string;
  name: string;
  day: WeekdayIndex;
  start: string; // HH:MM
  end: string; // HH:MM
  venue?: string;
  color: CourseColorKey;
  confidence: "high" | "review";
}

export interface TimetableParseResult {
  classes: ParsedTimetableClass[];
  warnings: string[];
  source: "ics" | "deterministic" | "ai";
}
