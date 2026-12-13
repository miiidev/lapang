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

export function checkAndRecordIpQuota(
  ipKey: string,
  todayStr: string,
): { allowed: boolean; remaining: number; limit: number } {
  const limit = Math.max(
    1,
    Number(process.env.AI_DAILY_LIMIT_PER_IP ?? "25") || 25,
  );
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
      "OPENROUTER_API_KEY is not configured. Add it to .env.local to enable AI parsing.",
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
