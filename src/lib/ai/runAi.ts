import { z } from "zod";
import {
  AiCallError,
  callChatJson,
  ChatContent,
  describeAiError,
} from "@/lib/ai/chatJson";
import {
  briefResponseToDraft,
  buildBriefRequest,
} from "@/lib/ai/briefPipeline";
import { resolveEndpoint, providerName } from "@/lib/ai/providers";
import {
  buildTimetableUserContent,
  TIMETABLE_SYSTEM_PROMPT,
  TimetableAiInput,
  timetableResponseToResult,
} from "@/lib/ai/timetablePipeline";
import { PlanReviewDraft } from "@/lib/ai/toPlanData";
import { isOwnModelReady, UserAiConfig } from "@/lib/ai/userModel";
import { TimetableParseResult } from "@/lib/timetable/types";

/**
 * Browser entry points for AI reading. With the user's own model the request
 * goes device → provider directly; otherwise it goes to Lapang's API routes.
 * A failing own model is reported (AiCallError), never silently retried on
 * Lapang's AI, so the user decides where their brief goes.
 */

export type AiVia = "own" | "lapang";

interface RunDeps {
  config: UserAiConfig;
  /** Force Lapang's AI for this request (the "Use Lapang AI" button). */
  useLapang?: boolean;
  fetchImpl?: typeof fetch;
}

function shouldUseOwn(deps: RunDeps): boolean {
  return !deps.useLapang && isOwnModelReady(deps.config);
}

async function callOwn(
  config: UserAiConfig,
  systemPrompt: string,
  userContent: ChatContent,
  fetchImpl?: typeof fetch,
): Promise<unknown> {
  const { baseUrl, headers } = resolveEndpoint(config);
  return callChatJson({
    baseUrl,
    headers,
    model: config.model.trim(),
    systemPrompt,
    userContent,
    fetchImpl,
  });
}

async function postLapang<T>(
  path: string,
  body: unknown,
  fallbackError: string,
  fetchImpl?: typeof fetch,
): Promise<T> {
  const fetcher = fetchImpl ?? fetch;
  const res = await fetcher(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;
  if (!res.ok) throw new Error(payload.error ?? fallbackError);
  return payload;
}

export async function readBriefWithAi(
  params: { brief: string; today: string } & RunDeps,
): Promise<{ draft: PlanReviewDraft; via: AiVia }> {
  const { brief, today, config, fetchImpl } = params;
  if (shouldUseOwn(params)) {
    const req = buildBriefRequest(brief, today);
    const parsed = await callOwn(
      config,
      req.systemPrompt,
      req.userContent,
      fetchImpl,
    );
    return {
      draft: briefResponseToDraft(parsed, brief, config.model.trim()),
      via: "own",
    };
  }
  const payload = await postLapang<{ draft: PlanReviewDraft }>(
    "/api/plan",
    { brief, today },
    "AI brief reader failed.",
    fetchImpl,
  );
  return { draft: payload.draft, via: "lapang" };
}

export async function parseTimetableWithAi(
  params: { input: TimetableAiInput } & RunDeps,
): Promise<{ result: TimetableParseResult; via: AiVia }> {
  const { input, config, fetchImpl } = params;
  const needsImages = Boolean(input.imageDataUrl);
  const ownCanDoIt = !needsImages || config.imageSupport !== "no";
  if (shouldUseOwn(params) && ownCanDoIt) {
    const parsed = await callOwn(
      config,
      TIMETABLE_SYSTEM_PROMPT,
      buildTimetableUserContent(input),
      fetchImpl,
    );
    return { result: timetableResponseToResult(parsed), via: "own" };
  }
  const result = await postLapang<TimetableParseResult>(
    "/api/timetable/parse",
    input,
    "AI timetable reader failed.",
    fetchImpl,
  );
  return { result, via: "lapang" };
}

// 1×1 PNG used to ask "can this model read images?".
const PROBE_IMAGE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const PROBE_PROMPT =
  'Reply with the JSON object {"ok": true} and nothing else.';

export type TestResult =
  | { ok: true; imageSupport: UserAiConfig["imageSupport"] }
  | { ok: false; message: string };

/** Checks the key + model with a tiny text request, then a tiny image request. */
export async function testUserModel(
  config: UserAiConfig,
  fetchImpl?: typeof fetch,
): Promise<TestResult> {
  const label = providerName(config.provider);
  try {
    await callOwn(config, PROBE_PROMPT, "ping", fetchImpl);
  } catch (err) {
    return { ok: false, message: describeAiError(err, label, config.provider) };
  }
  try {
    await callOwn(
      config,
      PROBE_PROMPT,
      [
        { type: "text", text: "ping" },
        { type: "image_url", image_url: { url: PROBE_IMAGE } },
      ],
      fetchImpl,
    );
    return { ok: true, imageSupport: "yes" };
  } catch (err) {
    const rejected = err instanceof AiCallError && err.kind === "bad_request";
    return { ok: true, imageSupport: rejected ? "no" : "unknown" };
  }
}

const ModelListSchema = z.object({
  data: z.array(z.object({ id: z.string().min(1).max(200) })).max(5000),
});

/** Model ids the provider offers for this key, sorted. Throws AiCallError. */
export async function listProviderModels(
  config: UserAiConfig,
  fetchImpl?: typeof fetch,
): Promise<string[]> {
  const fetcher = fetchImpl ?? fetch;
  const { baseUrl, headers } = resolveEndpoint(config);
  let res: Response;
  try {
    res = await fetcher(`${baseUrl}/models`, { headers });
  } catch {
    throw new AiCallError("network");
  }
  if (!res.ok) {
    throw new AiCallError(
      res.status === 401 || res.status === 403 ? "auth" : "server",
      res.status,
    );
  }
  const parsed = ModelListSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new AiCallError("invalid_json", res.status);
  const ids = parsed.data.data.map((m) => m.id.replace(/^models\//, ""));
  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
}
