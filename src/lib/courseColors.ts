export const COURSE_COLOR_KEYS = [
  "teal",
  "ocean",
  "plum",
  "emerald",
  "rose",
  "indigo",
  "cocoa",
  "slate",
] as const;

export type CourseColorKey = (typeof COURSE_COLOR_KEYS)[number];

export interface CourseColorToken {
  key: CourseColorKey;
  label: string;
  dot: string;
  bg: string;
  border: string;
  ink: string;
}

/**
 * 8 Modern Flat course palettes (excludes Amber & Red, which are reserved strictly for Urgency & Danger).
 */
export const COURSE_COLORS: Record<CourseColorKey, CourseColorToken> = {
  teal: {
    key: "teal",
    label: "Deep Teal",
    dot: "#0D7482",
    bg: "#E4F4F6",
    border: "#9CD3DC",
    ink: "#094E59",
  },
  ocean: {
    key: "ocean",
    label: "Ocean",
    dot: "#0284C7",
    bg: "#E0F2FE",
    border: "#7DD3FC",
    ink: "#0369A1",
  },
  plum: {
    key: "plum",
    label: "Plum",
    dot: "#7C3AED",
    bg: "#F3E8FF",
    border: "#D8B4FE",
    ink: "#5B21B6",
  },
  emerald: {
    key: "emerald",
    label: "Emerald",
    dot: "#059669",
    bg: "#ECFDF5",
    border: "#6EE7B7",
    ink: "#065F46",
  },
  rose: {
    key: "rose",
    label: "Rose",
    dot: "#DB2777",
    bg: "#FCE7F3",
    border: "#F9A8D4",
    ink: "#9D174D",
  },
  indigo: {
    key: "indigo",
    label: "Indigo",
    dot: "#4F46E5",
    bg: "#EEF2FF",
    border: "#A5B4FC",
    ink: "#3730A3",
  },
  cocoa: {
    key: "cocoa",
    label: "Cocoa",
    dot: "#9A5B25",
    bg: "#FDF3EB",
    border: "#E6C2A3",
    ink: "#6E3F17",
  },
  slate: {
    key: "slate",
    label: "Slate",
    dot: "#475569",
    bg: "#E3E9EE",
    border: "#C9D4DD",
    ink: "#1E293B",
  },
};

/** Extracts normalized Malaysian course code prefix like "CSC302" from "CSC 302 Software Eng" */
export function extractCourseCode(name: string): string {
  const match = name.trim().toUpperCase().match(/^([A-Z]{2,5})\s?(\d{3,4}[A-Z]?)/);
  if (match) return `${match[1]}${match[2]}`;
  return name.trim().toUpperCase().slice(0, 12);
}

/** Deterministically picks a flat course color from a course code/title so lectures & labs share hues */
export function pickCourseColor(nameOrCode: string): CourseColorKey {
  const key = extractCourseCode(nameOrCode);
  if (!key) return "teal";
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return COURSE_COLOR_KEYS[hash % COURSE_COLOR_KEYS.length];
}
