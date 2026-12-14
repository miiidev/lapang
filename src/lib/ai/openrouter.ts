/**
 * Lightweight server-side IP daily rate limiter + tolerant JSON extractor + OpenRouter caller.
 * Zero prompt/brief logging.
 */

import { AiCallError, callChatJson, ChatContent } from "@/lib/ai/chatJson";
import { resolveEndpoint } from "@/lib/ai/providers";

interface RateBucket {
  day: string;
  count: number;
}

const ipBuckets = new Map<string, RateBucket>();
const MAX_IP_BUCKETS = 10_000;

/**
 * Extracts a client IP preferring trusted edge headers over raw x-forwarded-for.
 */
export function getClientIp(req: Request): string {
  const trusted =
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0] ??
    req.headers.get("x-real-ip");
  if (trusted?.trim()) return trusted.trim();
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

/**
 * Rejects cross-site browser requests to server AI proxy routes.
 */
export function isSameOriginRequest(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const reqOrigin = new URL(req.url).origin;
      if (origin !== reqOrigin) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function checkAndRecordIpQuota(
  ipKey: string,
  todayStr: string,
): { allowed: boolean; remaining: number; limit: number } {
  const limit = Math.max(
    1,
    Number(process.env.AI_DAILY_LIMIT_PER_IP ?? "25") || 25,
  );
  if (ipBuckets.size >= MAX_IP_BUCKETS) {
    for (const [key, bucket] of ipBuckets) {
      if (bucket.day !== todayStr) ipBuckets.delete(key);
    }
    if (ipBuckets.size >= MAX_IP_BUCKETS) {
      const oldestKey = ipBuckets.keys().next().value;
      if (oldestKey !== undefined) ipBuckets.delete(oldestKey);
    }
  }
  const existing = ipBuckets.get(ipKey);

  if (!existing || existing.day !== todayStr) {
    ipBuckets.set(ipKey, { day: todayStr, count: 1 });
    return { allowed: true, remaining: limit - 1, limit };
  }

  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, limit };
  }

  existing.count += 1;
  return { allowed: true, remaining: limit - existing.count, limit };
}

export { extractJsonObject } from "@/lib/ai/chatJson";

export type OpenRouterMessageContent = ChatContent;

/**
 * Lapang's own AI (server only): OpenRouter with the server key, trying the
 * primary model then the fallback.
 */
export async function callOpenRouterJson(params: {
  systemPrompt: string;
  userContent: OpenRouterMessageContent;
  fetchImpl?: typeof fetch;
}): Promise<{ parsed: unknown; modelUsed: string }> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Lapang's AI service is not configured on this server. You can use your own model in Settings or build a plan manually.",
    );
  }

  const baseUrl = (
    process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1"
  ).replace(/\/+$/, "");
  const { headers } = resolveEndpoint({ provider: "openrouter", apiKey });

  const primary =
    process.env.OPENROUTER_MODEL ?? "nvidia/nemotron-3.5-super-vl:free";
  const fallback = process.env.OPENROUTER_FALLBACK_MODEL ?? "openrouter/free";
  const models = primary === fallback ? [primary] : [primary, fallback];

  let lastError: unknown = null;
  for (const model of models) {
    try {
      const parsed = await callChatJson({
        baseUrl,
        headers,
        model,
        systemPrompt: params.systemPrompt,
        userContent: params.userContent,
        fetchImpl: params.fetchImpl,
      });
      return { parsed, modelUsed: model };
    } catch (err) {
      lastError = err;
    }
  }

  const detail =
    lastError instanceof AiCallError
      ? ` (${lastError.kind}${lastError.status ? ` ${lastError.status}` : ""})`
      : "";
  throw new Error(
    `Lapang's AI couldn't read this right now${detail}. Try again, or build the plan manually.`,
  );
}
