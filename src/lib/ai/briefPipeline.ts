import { AiBriefOutputSchema } from "@/lib/ai/schema";
import { buildBriefSystemPrompt } from "@/lib/ai/systemPrompt";
import { aiOutputToPlanDraft, PlanReviewDraft } from "@/lib/ai/toPlanData";

/** Shared by /api/plan (Lapang's AI) and the browser (the user's own model). */
export const BRIEF_MIN_CHARS = 200;
export const BRIEF_MAX_CHARS = 12_000;

export function buildBriefRequest(brief: string, today: string) {
  return {
    systemPrompt: buildBriefSystemPrompt(today),
    userContent: `Read this university assignment brief and return structured JSON only:\n\n${brief}`,
  };
}

export function briefResponseToDraft(
  parsed: unknown,
  briefText: string,
  modelUsed: string,
): PlanReviewDraft {
  const aiOut = AiBriefOutputSchema.parse(parsed);
  return aiOutputToPlanDraft({ aiOut, briefText, modelUsed });
}
