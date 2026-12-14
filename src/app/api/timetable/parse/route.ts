import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  callOpenRouterJson,
  checkAndRecordIpQuota,
  getClientIp,
  isSameOriginRequest,
} from "@/lib/ai/openrouter";
import {
  buildTimetableUserContent,
  TIMETABLE_IMAGE_MAX,
  TIMETABLE_SYSTEM_PROMPT,
  TIMETABLE_TEXT_MAX,
  timetableResponseToResult,
} from "@/lib/ai/timetablePipeline";
import { getTodayMY } from "@/lib/dates";

export const maxDuration = 60;

const RequestSchema = z
  .object({
    text: z.string().max(TIMETABLE_TEXT_MAX).optional(),
    imageDataUrl: z
      .string()
      .max(TIMETABLE_IMAGE_MAX)
      .refine((v) => v.startsWith("data:image/"), {
        message: "Expected image data URL",
      })
      .optional(),
  })
  .refine((v) => Boolean(v.text?.trim() || v.imageDataUrl), {
    message: "Provide timetable text or screenshot image.",
  });

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const ip = getClientIp(req);
  const quota = checkAndRecordIpQuota(ip, getTodayMY());
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `Daily AI limit (${quota.limit}) reached. Use deterministic .ics or text paste.`,
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsedReq = RequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: parsedReq.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }

  const { text, imageDataUrl } = parsedReq.data;
  const userContent = buildTimetableUserContent({ text, imageDataUrl });

  try {
    const { parsed } = await callOpenRouterJson({
      systemPrompt: TIMETABLE_SYSTEM_PROMPT,
      userContent,
    });

    return NextResponse.json(timetableResponseToResult(parsed));
  } catch (err) {
    const safeMsg =
      err instanceof Error && err.message.startsWith("Lapang's AI")
        ? err.message
        : "AI timetable extraction failed.";
    return NextResponse.json({ error: safeMsg }, { status: 502 });
  }
}
