import { z } from "zod";
import { isValidDateStr, isValidTimeStr } from "@/lib/dates";

/**
 * Lenient Zod v4 schema for AI JSON output.
 * Uses `.nullish().transform(...)` per Zod 4 optional-key rules so missing/null LLM fields normalize cleanly.
 */

const LenientNumberOrNull = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const n = typeof val === "number" ? val : Number(String(val).replace(/%/g, "").trim());
    return Number.isFinite(n) ? n : null;
  });

export const AiDeliverableSchema = z.object({
  name: z
    .string()
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 300) : "Main Deliverable")),
  due_date: z
    .string()
    .nullish()
    .transform((v) => {
      const clean = v?.trim() ?? "";
      return isValidDateStr(clean) ? clean : null;
    }),
  due_time: z
    .string()
    .nullish()
    .transform((v) => {
      const clean = v?.trim() ?? "";
      return isValidTimeStr(clean) ? clean : null;
    }),
  due_date_assumed: z
    .boolean()
    .nullish()
    .transform((v) => Boolean(v)),
  weight_percent: LenientNumberOrNull.transform((n) =>
    n !== null && n >= 0 && n <= 100 ? n : null
  ),
});

export const AiRubricSchema = z.object({
  criterion: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.slice(0, 300)),
  weight_percent: LenientNumberOrNull.transform((n) =>
    n !== null && n >= 0 && n <= 100 ? n : null
  ),
  source_quote: z
    .string()
    .nullish()
    .transform((v) => (v ? v.trim().slice(0, 600) : "")),
});

export const AiStepSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.slice(0, 300)),
  est_hours: LenientNumberOrNull.transform((n) => {
    if (n === null || n <= 0) return 1;
    // Snap to 0.25h increments, clamp 0.5..16
    const snapped = Math.round(n * 4) / 4;
    return Math.max(0.5, Math.min(16, snapped));
  }),
  linked_criterion: z
    .string()
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 300) : null)),
  deliverable_index: z
    .number()
    .int()
    .nullish()
    .transform((v) => (typeof v === "number" && v >= 0 ? v : 0)),
  uncertain: z
    .boolean()
    .nullish()
    .transform((v) => Boolean(v)),
});

export const AiBriefOutputSchema = z.object({
  title: z
    .string()
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 200) : "Untitled Assignment")),
  short_label: z
    .string()
    .nullish()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 16) : undefined)),
  deliverables: z
    .array(AiDeliverableSchema)
    .nullish()
    .transform((arr) =>
      arr && arr.length > 0
        ? arr
        : [
            {
              name: "Final Submission",
              due_date: null,
              due_time: null,
              due_date_assumed: false,
              weight_percent: null,
            },
          ]
    ),
  rubric: z
    .array(AiRubricSchema)
    .nullish()
    .transform((arr) => arr ?? []),
  format_requirements: z
    .object({
      word_count: z
        .string()
        .nullish()
        .transform((v) => (v && v.trim() ? v.trim().slice(0, 200) : null)),
      citation_style: z
        .string()
        .nullish()
        .transform((v) => (v && v.trim() ? v.trim().slice(0, 200) : null)),
      other: z
        .string()
        .nullish()
        .transform((v) => (v && v.trim() ? v.trim().slice(0, 400) : null)),
    })
    .nullish()
    .transform(
      (v) =>
        v ?? {
          word_count: null,
          citation_style: null,
          other: null,
        }
    ),
  warnings: z
    .array(z.string())
    .nullish()
    .transform((arr) => (arr ?? []).map((w) => w.trim().slice(0, 400)).filter(Boolean)),
  steps: z
    .array(AiStepSchema)
    .nullish()
    .transform((arr) =>
      arr && arr.length > 0
        ? arr
        : [
            {
              title: "Outline & plan deliverable structure",
              est_hours: 1,
              linked_criterion: null,
              deliverable_index: 0,
              uncertain: false,
            },
            {
              title: "Complete main draft",
              est_hours: 2,
              linked_criterion: null,
              deliverable_index: 0,
              uncertain: false,
            },
            {
              title: "Review against rubric & submit",
              est_hours: 1,
              linked_criterion: null,
              deliverable_index: 0,
              uncertain: false,
            },
          ]
    ),
});

export type AiBriefOutput = z.infer<typeof AiBriefOutputSchema>;
