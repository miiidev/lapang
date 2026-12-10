import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { callOpenRouterJson, checkAndRecordIpQuota } from "@/lib/ai/openrouter";
import { AiBriefOutputSchema } from "@/lib/ai/schema";
import { buildBriefSystemPrompt } from "@/lib/ai/systemPrompt";
import { aiOutputToPlanDraft } from "@/lib/ai/toPlanData";
import { getTodayMY, isValidDateStr } from "@/lib/dates";

export const maxDuration = 60;

const PlanRequestSchema = z.object({
  brief: z
    .string()
    .trim()
    .min(200, "Paste at least 200 characters so Lapang can read the deliverables and rubric.")
    .max(12_000, "Brief exceeds 12,000 characters. Trim appendices or split into two briefs."),
  today: z
    .string()
    .refine(isValidDateStr, { message: "Expected YYYY-MM-DD today string." })
    .optional(),
});

export async function POST(req: NextRequest) {
  const today = getTodayMY();
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const quota = checkAndRecordIpQuota(ip, today);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `Daily AI limit (${quota.limit}) reached. You can still build a plan manually.`,
      },
      { status: 429 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsedReq = PlanRequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: parsedReq.error.issues[0]?.message ?? "Invalid brief payload." },
      { status: 400 }
    );
  }

  const effectiveToday = parsedReq.data.today ?? today;
  const briefText = parsedReq.data.brief;

  try {
    const { parsed, modelUsed } = await callOpenRouterJson({
      systemPrompt: buildBriefSystemPrompt(effectiveToday),
      userContent: `Read this university assignment brief and return structured JSON only:\n\n${briefText}`,
    });

    const aiOut = AiBriefOutputSchema.parse(parsed);
    const draft = aiOutputToPlanDraft({
      aiOut,
      briefText,
      modelUsed,
    });

    // Brief text is never persisted or logged; immediately return structured draft
    return NextResponse.json({ draft });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI brief extraction failed. Try manual plan creation.",
      },
      { status: 502 }
    );
  }
}
