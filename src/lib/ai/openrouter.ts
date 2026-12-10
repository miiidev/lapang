/**
 * Lightweight server-side IP daily rate limiter + tolerant JSON extractor + OpenRouter caller.
 * Zero prompt/brief logging.
 */

interface RateBucket {
  day: string;
  count: number;
}

const ipBuckets = new Map<string, RateBucket>();

export function checkAndRecordIpQuota(
  ipKey: string,
  todayStr: string
): { allowed: boolean; remaining: number; limit: number } {
  const limit = Math.max(
    1,
    Number(process.env.AI_DAILY_LIMIT_PER_IP ?? "25") || 25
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

/**
 * Tolerantly extracts the first valid JSON object from an LLM response (stripping markdown fences/prose).
 */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();

  // Strip ```json ... ``` fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: locate outermost { ... }
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("AI response did not contain valid JSON.");
  }
}

export type OpenRouterMessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export async function callOpenRouterJson(params: {
  systemPrompt: string;
  userContent: OpenRouterMessageContent;
  fetchImpl?: typeof fetch;
}): Promise<{ parsed: unknown; modelUsed: string }> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENROUTER_API_KEY is not configured. Add it to .env.local to enable AI parsing."
    );
  }

  const baseUrl = (
    process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1"
  ).replace(/\/+$/, "");

  const primary =
    process.env.OPENROUTER_MODEL ?? "nvidia/nemotron-3.5-super-vl:free";
  const fallback =
    process.env.OPENROUTER_FALLBACK_MODEL ?? "openrouter/free";

  const models = primary === fallback ? [primary] : [primary, fallback];
  const fetcher = params.fetchImpl ?? fetch;

  let lastError: Error | null = null;

  for (const model of models) {
    // Some :free endpoints reject `response_format: { type: "json_object" }` with 400;
    // try JSON mode first, then fall back to plain prompt-enforced JSON extraction.
    for (const useJsonMode of [true, false]) {
      try {
        const body: Record<string, unknown> = {
          model,
          temperature: 0.1,
          messages: [
            { role: "system", content: params.systemPrompt },
            { role: "user", content: params.userContent },
          ],
        };
        if (useJsonMode) {
          body.response_format = { type: "json_object" };
        }

        const res = await fetcher(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://lapang.app",
            "X-Title": "Lapang",
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          // Only retry without json_object if the provider rejected the parameter (400/422)
          if (useJsonMode && (res.status === 400 || res.status === 422)) {
            continue;
          }
          throw new Error(`OpenRouter HTTP ${res.status} on model ${model}`);
        }

        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error(`Empty response from model ${model}`);
        }

        const parsed = extractJsonObject(content);
        return { parsed, modelUsed: model };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("AI call failed");
        break;
      }
    }
  }

  throw lastError ?? new Error("All configured OpenRouter models failed.");
}
