import { addDays } from "@/lib/dates";
import { PlanRecord, TimetableData } from "@/lib/schedule/types";
import { StorageRepository } from "@/lib/storage/types";

/**
 * Generates a realistic Malaysian university semester anchored to `today`
 * so portfolio demos and quick testing always show live, relevant study blocks.
 */
export function buildSampleSemester(today: string): {
  timetable: TimetableData;
  plans: Array<{ id: string; title: string; data: PlanRecord["data"] }>;
} {
  const timetable: TimetableData = {
    version: 1,
    skipped: false,
    studyWindow: { start: "08:00", end: "22:30" },
    maxHoursPerDay: 4,
    breakMinutes: 15,
    preferredTime: "afternoon",
    skipMalaysianHolidays: true,
    classes: [
      {
        id: "cls-csc302-lec",
        day: 0,
        start: "09:00",
        end: "11:00",
        name: "CSC302 Software Engineering",
        venue: "DK2",
        color: "teal",
      },
      {
        id: "cls-sta204-lec",
        day: 1,
        start: "10:00",
        end: "12:00",
        name: "STA204 Applied Statistics",
        venue: "Lecture Hall A",
        color: "ocean",
      },
      {
        id: "cls-csc302-thu",
        day: 3,
        start: "09:00",
        end: "11:00",
        name: "CSC302 Software Engineering",
        venue: "Lecture Hall B",
        color: "teal",
      },
      {
        id: "cls-sta204-lab",
        day: 4,
        start: "08:30",
        end: "10:00",
        name: "STA204 Applied Statistics",
        venue: "Computer Lab 3",
        color: "ocean",
      },
      {
        id: "cls-mgt210-tut",
        day: 4,
        start: "14:30",
        end: "16:30",
        name: "MGT210 Technology Ethics",
        venue: "Tutorial Room 5",
        color: "plum",
      },
    ],
    daysOff: [],
    busy: [],
    cancelledClasses: [],
  };

  const fypDue = addDays(today, 8);
  const ethicsDue = addDays(today, 4);

  const plans: Array<{ id: string; title: string; data: PlanRecord["data"] }> = [
    {
      id: "sample-csc302-fyp",
      title: "CSC302 FYP Proposal",
      data: {
        version: 1,
        source: "ai",
        model: "sample",
        shortLabel: "CSC302 · FYP",
        color: "teal",
        settings: { bufferDays: 1 },
        deliverables: [
          {
            id: "del-fyp-prop",
            name: "Final Year Project Proposal PDF",
            due_date: fypDue,
            due_time: "17:00",
            due_date_assumed: false,
            date_confirmed: true,
            weight_percent: 30,
          },
        ],
        rubric: [
          {
            criterion: "Literature Review",
            weight_percent: 20,
            source_quote:
              "Synthesize at least 5 peer-reviewed sources published within the last 5 years.",
          },
          {
            criterion: "Technical Design",
            weight_percent: 25,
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
          word_count: "2,000 – 2,500 words",
          citation_style: "APA 7th Edition",
          other: "Submit single PDF via university portal before 5:00 PM",
        },
        warnings: [],
        steps: [
          {
            id: "step-fyp-1",
            order: 0,
            title: "Literature review & 5 peer-reviewed sources",
            est_hours: 2,
            linked_criterion: "Literature Review",
            deliverable_id: "del-fyp-prop",
            uncertain: false,
            done: true,
            sessions: [
              {
                id: "sess-fyp-1a",
                date: addDays(today, -1),
                start: "14:00",
                end: "16:00",
                done: true,
              },
            ],
            unscheduled_hours: 0,
          },
          {
            id: "step-fyp-2",
            order: 1,
            title: "Draft methodology & system diagram",
            est_hours: 1.5,
            linked_criterion: "Technical Design",
            deliverable_id: "del-fyp-prop",
            uncertain: false,
            done: false,
            sessions: [
              {
                id: "sess-fyp-2a",
                date: today,
                start: "14:00",
                end: "15:30",
                done: false,
              },
            ],
            unscheduled_hours: 0,
          },
          {
            id: "step-fyp-3",
            order: 2,
            title: "Ethics form & 14-week Gantt timeline",
            est_hours: 1.5,
            linked_criterion: "Feasibility & Timeline",
            deliverable_id: "del-fyp-prop",
            uncertain: false,
            done: false,
            sessions: [
              {
                id: "sess-fyp-3a",
                date: addDays(today, 1),
                start: "10:30",
                end: "12:00",
                done: false,
              },
            ],
            unscheduled_hours: 0,
          },
        ],
      },
    },
    {
      id: "sample-mgt210-case",
      title: "MGT210 Ethics Case Study",
      data: {
        version: 1,
        source: "ai",
        model: "sample",
        shortLabel: "MGT210",
        color: "plum",
        settings: { bufferDays: 1 },
        deliverables: [
          {
            id: "del-mgt-case",
            name: "Case Study Reflection Brief",
            due_date: ethicsDue,
            due_time: "23:59",
            due_date_assumed: false,
            date_confirmed: true,
            weight_percent: 15,
          },
        ],
        rubric: [
          {
            criterion: "Stakeholder Analysis",
            weight_percent: 50,
            source_quote:
              "Evaluate impacts across primary and secondary stakeholders using two ethical frameworks.",
          },
        ],
        format_requirements: {
          word_count: "1,200 words",
          citation_style: "APA 7th",
          other: null,
        },
        warnings: [],
        steps: [
          {
            id: "step-mgt-1",
            order: 0,
            title: "Outline ethics case study frameworks",
            est_hours: 1,
            linked_criterion: "Stakeholder Analysis",
            deliverable_id: "del-mgt-case",
            uncertain: false,
            done: false,
            sessions: [
              {
                id: "sess-mgt-1a",
                date: today,
                start: "20:00",
                end: "21:00",
                done: false,
              },
            ],
            unscheduled_hours: 0,
          },
        ],
      },
    },
  ];

  return { timetable, plans };
}

export async function loadSampleSemesterIntoRepo(
  repo: StorageRepository,
  today: string
): Promise<void> {
  const { timetable, plans } = buildSampleSemester(today);
  await repo.clearAll();
  await repo.saveTimetable(timetable);
  for (const p of plans) {
    await repo.createPlan(p);
  }
}
