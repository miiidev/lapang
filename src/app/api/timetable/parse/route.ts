import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  callOpenRouterJson,
  checkAndRecordIpQuota,
  OpenRouterMessageContent,
} from "@/lib/ai/openrouter";
import { extractCourseCode, pickCourseColor } from "@/lib/courseColors";
import { getTodayMY, isValidTimeStr, WeekdayIndex } from "@/lib/dates";
import { minutesToTime, snapNearest15, timeToMinutes } from "@/lib/schedule/time";

export const maxDuration = 60;

const RequestSchema = z
  .object({
    text: z.string().max(15_000).optional(),
    imageDataUrl: z
      .string()
      .max(2_500_000)
      .refine((v) => v.startsWith("data:image/"), {
        message: "Expected image data URL",
      })
      .optional(),
  })
  .refine((v) => Boolean(v.text?.trim() || v.imageDataUrl), {
    message: "Provide timetable text or screenshot image.",
  });

const AiClassSchema = z.object({
  name: z.string().trim().min(1).max(120),
  day: z.number().int().min(0).max(6),
  start: z.string().trim(),
  end: z.string().trim(),
  venue: z.string().trim().max(80).nullish(),
  confidence: z.enum(["high", "review"]).optional(),
});

const AiTimetableResponseSchema = z.object({
  classes: z.array(AiClassSchema).default([]),
  warnings: z.array(z.string().max(300)).default([]),
});

const TIMETABLE_SYSTEM_PROMPT = `You extract university weekly class timetables into strict JSON.
Rules:
- Return ONLY a JSON object with shape:
  {
    "classes": [
      {
        "name": "CSC302 Software Engineering",
        "day": 0,
        "start": "09:00",
        "end": "11:00",
        "venue": "DK2",
        "confidence": "high"
      }
    ],
    "warnings": []
  }
- "day" uses Monday = 0, Tuesday = 1, Wednesday = 2, Thursday = 3, Friday = 4, Saturday = 5, Sunday = 6 (Malay: Isnin=0, Selasa=1, Rabu=2, Khamis=3, Jumaat=4, Sabtu=5, Ahad=6).
- "start" and "end" MUST be 24-hour "HH:MM" strings (e.g. "14:00").
- Set "confidence": "review" if a slot is blurry, ambiguous, or alternating odd/even week.
- Never invent classes that are not in the input.`;

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const quota = checkAndRecordIpQuota(ip, getTodayMY());
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI limit (${quota.limit}) reached. Use deterministic .ics or text paste.` },
      { status: 429 }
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
      { status: 400 }
    );
  }

  const { text, imageDataUrl } = parsedReq.data;
  const userContent: OpenRouterMessageContent = imageDataUrl
    ? [
        {
          type: "text",
          text: text?.trim()
            ? `Extract all weekly classes from this timetable image and text:\n${text.trim()}`
            : "Extract all weekly classes from this university timetable screenshot.",
        },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : `Extract all weekly classes from this university portal timetable paste:\n\n${text?.trim()}`;

  try {
    const { parsed } = await callOpenRouterJson({
      systemPrompt: TIMETABLE_SYSTEM_PROMPT,
      userContent,
    });

    const aiOut = AiTimetableResponseSchema.parse(parsed);
    let seq = 1;
    const classes = aiOut.classes
      .filter((c) => isValidTimeStr(c.start) && isValidTimeStr(c.end))
      .map((c) => {
        const sMin = snapNearest15(timeToMinutes(c.start));
        const eMin = snapNearest15(timeToMinutes(c.end));
        return {
          id: `ai_cls_${seq++}`,
          code: extractCourseCode(c.name),
          name: c.name.slice(0, 100),
          day: c.day as WeekdayIndex,
          start: minutesToTime(sMin),
          end: minutesToTime(eMin),
          venue: c.venue ? c.venue : undefined,
          color: pickCourseColor(c.name),
          confidence: c.confidence ?? ("high" as const),
        };
      })
      .filter((c) => timeToMinutes(c.end) > timeToMinutes(c.start));

    return NextResponse.json({
      classes,
      warnings: aiOut.warnings,
      source: "ai",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI timetable extraction failed.",
      },
      { status: 502 }
    );
  }
}
