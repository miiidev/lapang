import { verifyRubricQuotes } from "@/lib/ai/quotes";
import { AiBriefOutput } from "@/lib/ai/schema";
import { extractCourseCode, pickCourseColor } from "@/lib/courseColors";
import { addDays } from "@/lib/dates";
import { PlanData } from "@/lib/schedule/types";

export interface PlanReviewDraft {
  planId?: string; // set when editing an existing plan
  title: string;
  data: PlanData;
}

export function aiOutputToPlanDraft(params: {
  aiOut: AiBriefOutput;
  briefText: string;
  modelUsed: string | null;
}): PlanReviewDraft {
  const { aiOut, briefText, modelUsed } = params;

  const deliverables = aiOut.deliverables.map((d, idx) => ({
    id: `del_${idx + 1}`,
    name: d.name,
    due_date: d.due_date,
    due_time: d.due_time ?? (d.due_date ? "17:00" : null),
    due_date_assumed: d.due_date_assumed,
    // Require explicit human confirmation when due_date was assumed or missing
    date_confirmed: Boolean(d.due_date && !d.due_date_assumed),
    weight_percent: d.weight_percent,
  }));

  const verifiedRubric = verifyRubricQuotes(
    aiOut.rubric.map((r) => ({
      criterion: r.criterion,
      weight_percent: r.weight_percent,
      source_quote: r.source_quote,
    })),
    briefText
  );

  const steps = aiOut.steps.map((s, idx) => {
    const targetDel =
      deliverables[s.deliverable_index] ?? deliverables[0] ?? null;
    return {
      id: `step_${idx + 1}`,
      order: idx,
      title: s.title,
      est_hours: s.est_hours,
      linked_criterion: s.linked_criterion,
      deliverable_id: targetDel ? targetDel.id : null,
      uncertain: s.uncertain,
      done: false,
      sessions: [],
      unscheduled_hours: 0,
    };
  });

  const code = extractCourseCode(aiOut.title);
  const shortLabel =
    aiOut.short_label ?? (code.length >= 4 ? code.slice(0, 16) : undefined);

  return {
    title: aiOut.title,
    data: {
      version: 1,
      source: modelUsed ? "ai" : "manual",
      model: modelUsed,
      deliverables,
      rubric: verifiedRubric,
      format_requirements: aiOut.format_requirements,
      warnings: aiOut.warnings,
      steps,
      settings: { bufferDays: 1 },
      color: pickCourseColor(aiOut.title),
      shortLabel,
    },
  };
}

/**
 * Merges a second brief (e.g. a separate rubric PDF or group milestone sheet) into an existing review draft.
 */
export function mergeSecondBriefIntoDraft(
  base: PlanReviewDraft,
  incoming: PlanReviewDraft
): PlanReviewDraft {
  const existingDelNames = new Set(
    base.data.deliverables.map((d) => d.name.toLowerCase())
  );
  const extraDeliverables = incoming.data.deliverables
    .filter((d) => !existingDelNames.has(d.name.toLowerCase()))
    .map((d, idx) => ({
      ...d,
      id: `del_m_${base.data.deliverables.length + idx + 1}`,
    }));

  const mergedDeliverables = [
    ...base.data.deliverables,
    ...extraDeliverables,
  ];
  const primaryDelId = mergedDeliverables[0]?.id ?? null;

  const existingCriteria = new Set(
    base.data.rubric.map((r) => r.criterion.toLowerCase())
  );
  const mergedRubric = [
    ...base.data.rubric,
    ...incoming.data.rubric.filter(
      (r) => !existingCriteria.has(r.criterion.toLowerCase())
    ),
  ];

  const existingStepTitles = new Set(
    base.data.steps.map((s) => s.title.toLowerCase())
  );
  const appendedSteps = incoming.data.steps
    .filter((s) => !existingStepTitles.has(s.title.toLowerCase()))
    .map((s, idx) => ({
      ...s,
      id: `step_m_${base.data.steps.length + idx + 1}`,
      order: base.data.steps.length + idx,
      deliverable_id: primaryDelId,
    }));

  const mergedWarnings = [
    ...new Set([...base.data.warnings, ...incoming.data.warnings]),
  ];

  return {
    ...base,
    data: {
      ...base.data,
      deliverables: mergedDeliverables,
      rubric: mergedRubric,
      steps: [...base.data.steps, ...appendedSteps],
      warnings: mergedWarnings,
      format_requirements: {
        word_count:
          base.data.format_requirements.word_count ??
          incoming.data.format_requirements.word_count,
        citation_style:
          base.data.format_requirements.citation_style ??
          incoming.data.format_requirements.citation_style,
        other:
          base.data.format_requirements.other ??
          incoming.data.format_requirements.other,
      },
    },
  };
}

export function buildSampleBriefText(todayStr: string): string {
  const dueDate = addDays(todayStr, 8);
  return `FACULTY OF COMPUTER SCIENCE & INFORMATION TECHNOLOGY
CSC302 — SOFTWARE ENGINEERING: FINAL YEAR PROJECT PROPOSAL (30%)

Submission Deadline: ${dueDate} at 17:00 (5:00 PM MYT) via Student Portal as a single PDF.
Late submissions incur a 10% deduction per calendar day.

FORMAT REQUIREMENTS
- Length: 2,000 to 2,500 words (excluding references and appendices)
- Referencing: APA 7th Edition

ASSESSMENT RUBRIC
1. Problem Statement & Scope (30%): Clearly define the target problem, user pain points, and measurable project objectives.
2. Literature Review (20%): Synthesize at least 5 peer-reviewed sources published within the last 5 years.
3. Technical Design (35%): Justify system architecture choices and include a clear data-flow diagram.
4. Feasibility & Timeline (15%): Include a realistic 14-week Gantt chart and risk mitigation matrix.`;
}

export function buildOfflineSampleDraft(todayStr: string): PlanReviewDraft {
  const brief = buildSampleBriefText(todayStr);
  const dueDate = addDays(todayStr, 8);
  return aiOutputToPlanDraft({
    briefText: brief,
    modelUsed: "sample-instant",
    aiOut: {
      title: "CSC302 Final Year Project Proposal",
      short_label: "CSC302 · FYP",
      deliverables: [
        {
          name: "FYP Proposal Report PDF",
          due_date: dueDate,
          due_time: "17:00",
          due_date_assumed: false,
          weight_percent: 30,
        },
      ],
      rubric: [
        {
          criterion: "Problem Statement & Scope",
          weight_percent: 30,
          source_quote:
            "Clearly define the target problem, user pain points, and measurable project objectives.",
        },
        {
          criterion: "Literature Review",
          weight_percent: 20,
          source_quote:
            "Synthesize at least 5 peer-reviewed sources published within the last 5 years.",
        },
        {
          criterion: "Technical Design",
          weight_percent: 35,
          source_quote:
            "Justify system architecture choices and include a clear data-flow diagram.",
        },
        {
          criterion: "Feasibility & Timeline",
          weight_percent: 15,
          source_quote:
            "Include a realistic 14-week Gantt chart and risk mitigation matrix.",
        },
      ],
      format_requirements: {
        word_count: "2,000 to 2,500 words",
        citation_style: "APA 7th Edition",
        other: "Single PDF via Student Portal before 5:00 PM MYT",
      },
      warnings: ["Late submissions incur a 10% deduction per calendar day."],
      steps: [
        {
          title: "Define problem statement, scope & objectives",
          est_hours: 1.5,
          linked_criterion: "Problem Statement & Scope",
          deliverable_index: 0,
          uncertain: false,
        },
        {
          title: "Literature review & 5 peer-reviewed sources",
          est_hours: 2,
          linked_criterion: "Literature Review",
          deliverable_index: 0,
          uncertain: false,
        },
        {
          title: "Draft methodology & data-flow diagram",
          est_hours: 1.5,
          linked_criterion: "Technical Design",
          deliverable_index: 0,
          uncertain: false,
        },
        {
          title: "14-week Gantt timeline, risk matrix & APA check",
          est_hours: 1,
          linked_criterion: "Feasibility & Timeline",
          deliverable_index: 0,
          uncertain: false,
        },
      ],
    },
  });
}

export function buildBlankManualDraft(todayStr: string): PlanReviewDraft {
  return {
    title: "New Assignment Plan",
    data: {
      version: 1,
      source: "manual",
      model: null,
      shortLabel: "ASSIGNMENT",
      color: "teal",
      settings: { bufferDays: 1 },
      deliverables: [
        {
          id: "del_1",
          name: "Final Submission",
          due_date: addDays(todayStr, 7),
          due_time: "17:00",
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
      steps: [
        {
          id: "step_1",
          order: 0,
          title: "Research & outline structure",
          est_hours: 1.5,
          linked_criterion: null,
          deliverable_id: "del_1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
        {
          id: "step_2",
          order: 1,
          title: "Complete main draft",
          est_hours: 2,
          linked_criterion: null,
          deliverable_id: "del_1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
        {
          id: "step_3",
          order: 2,
          title: "Proofread & submit",
          est_hours: 1,
          linked_criterion: null,
          deliverable_id: "del_1",
          uncertain: false,
          done: false,
          sessions: [],
          unscheduled_hours: 0,
        },
      ],
    },
  };
}
