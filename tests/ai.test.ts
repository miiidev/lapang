import { describe, expect, it } from "vitest";
import { extractJsonObject } from "@/lib/ai/openrouter";
import { verifyRubricQuotes } from "@/lib/ai/quotes";
import { AiBriefOutputSchema } from "@/lib/ai/schema";
import {
  buildOfflineSampleDraft,
  mergeSecondBriefIntoDraft,
} from "@/lib/ai/toPlanData";

describe("AI brief extraction, quote verification, and second-brief merge", () => {
  it("extracts JSON tolerantly even when wrapped in markdown fences and prose", () => {
    const raw = `Here is the breakdown:\n\`\`\`json\n{"title": "STA204 Lab Report", "steps": [{"title": "Clean CSV", "est_hours": "1.5"}]}\n\`\`\`\nHope this helps!`;
    const obj = extractJsonObject(raw);
    const parsed = AiBriefOutputSchema.parse(obj);
    expect(parsed.title).toBe("STA204 Lab Report");
    expect(parsed.steps[0].est_hours).toBe(1.5);
    // Default deliverable injected cleanly when omitted
    expect(parsed.deliverables).toHaveLength(1);
  });

  it("verifies verbatim rubric quotes and flags hallucinated quotes", () => {
    const brief =
      "Students must synthesize at least 5 peer-reviewed sources published within the last 5 years.";
    const checked = verifyRubricQuotes(
      [
        {
          criterion: "Lit Review",
          weight_percent: 20,
          source_quote:
            "synthesize at least 5 peer-reviewed sources published within the last 5 years",
        },
        {
          criterion: "Hallucinated",
          weight_percent: 10,
          source_quote: "Must include a 30-minute video presentation",
        },
      ],
      brief
    );

    expect(checked[0].quote_unverified).toBe(false);
    expect(checked[1].quote_unverified).toBe(true);
  });

  it("merges a second brief without duplicating existing rubric criteria or steps", () => {
    const base = buildOfflineSampleDraft("2026-12-10");
    const extra = buildOfflineSampleDraft("2026-12-10");
    extra.data.rubric.push({
      criterion: "Oral Presentation",
      weight_percent: 10,
      source_quote: "10-minute slide deck defense",
    });
    extra.data.steps.push({
      id: "s_extra",
      order: 0,
      title: "Prepare 10-minute defense slides",
      est_hours: 1.5,
      linked_criterion: "Oral Presentation",
      deliverable_id: "del_1",
      uncertain: false,
      done: false,
      sessions: [],
      unscheduled_hours: 0,
    });

    const merged = mergeSecondBriefIntoDraft(base, extra);
    expect(merged.data.rubric).toHaveLength(base.data.rubric.length + 1);
    expect(merged.data.steps).toHaveLength(base.data.steps.length + 1);
  });
});
