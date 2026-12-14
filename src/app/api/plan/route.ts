import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  callOpenRouterJson,
  checkAndRecordIpQuota,
  getClientIp,
  isSameOriginRequest,
} from "@/lib/ai/openrouter";
import {
  BRIEF_MAX_CHARS,
  BRIEF_MIN_CHARS,
  briefResponseToDraft,
  buildBriefRequest,
} from "@/lib/ai/briefPipeline";
import { getTodayMY, isValidDateStr } from "@/lib/dates";

export const maxDuration = 60;

const PlanRequestSchema = z.object({
  brief: z
    .string()
    .trim()
    .min(
      BRIEF_MIN_CHARS,
      "Paste at least 200 characters so Lapang can read the deliverables and rubric.",
    )
    .max(
      BRIEF_MAX_CHARS,
      "Brief exceeds 12,000 characters. Trim appendices or split into two briefs.",
    ),
  today: z
    .string()
    .refine(isValidDateStr, { message: "Expected YYYY-MM-DD today string." })
    .optional(),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const today = getTodayMY();
  const ip = getClientIp(req);
  const quota = checkAndRecordIpQuota(ip, today);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `Daily AI limit (${quota.limit}) reached. You can still build a plan manually.`,
      },
      { status: 429 },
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
      { status: 400 },
    );
  }

  const effectiveToday = parsedReq.data.today ?? today;
  const briefText = parsedReq.data.brief;

  try {
    const { parsed, modelUsed } = await callOpenRouterJson(
      buildBriefRequest(briefText, effectiveToday),
    );
    const draft = briefResponseToDraft(parsed, briefText, modelUsed);

    // Brief text is never persisted or logged; immediately return structured draft
    return NextResponse.json({ draft });
  } catch (err) {
    const safeMsg =
      err instanceof Error && err.message.startsWith("Lapang's AI")
        ? err.message
        : "AI brief extraction failed. Try manual plan creation.";
    return NextResponse.json({ error: safeMsg }, { status: 502 });
  }
}
