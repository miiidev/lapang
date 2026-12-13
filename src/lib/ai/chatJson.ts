/**
 * One OpenAI-compatible "return JSON" call, shared by Lapang's server (its own
 * OpenRouter key) and the browser (the user's own key). Never logs prompts,
 * briefs or keys.
 */

export type ChatContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export type AiErrorKind =
  | "auth"
  | "not_found"
  | "rate_limit"
  | "bad_request"
  | "server"
  | "network"
  | "empty"
  | "invalid_json";

export class AiCallError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    readonly status?: number,
    readonly model?: string,
  ) {
    super(
      `AI call failed (${kind}${status ? ` ${status}` : ""}${model ? ` on ${model}` : ""})`,
    );
    this.name = "AiCallError";
  }
}

/** Tolerantly extracts the first JSON object from an LLM reply (strips fences/prose). */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("AI response did not contain valid JSON.");
  }
}

function kindForStatus(status: number): AiErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not_found";
  if (status === 429 || status === 402) return "rate_limit";
  if (status >= 500) return "server";
  return "bad_request";
}

export interface ChatJsonParams {
  baseUrl: string;
  headers: Record<string, string>;
  model: string;
  systemPrompt: string;
  userContent: ChatContent;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

/**
 * Calls /chat/completions and returns the parsed JSON object. Tries JSON mode
 * first; some models reject `response_format` with 400/422, so it retries once
 * with prompt-enforced JSON.
 */
export async function callChatJson(params: ChatJsonParams): Promise<unknown> {
  const fetcher = params.fetchImpl ?? fetch;

  for (const useJsonMode of [true, false]) {
    const body: Record<string, unknown> = {
      model: params.model,
      temperature: 0.1,
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userContent },
      ],
      ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
    };

    let res: Response;
    try {
      res = await fetcher(`${params.baseUrl}/chat/completions`, {
        method: "POST",
        headers: params.headers,
        body: JSON.stringify(body),
        signal: params.signal,
      });
    } catch {
      throw new AiCallError("network", undefined, params.model);
    }

    if (!res.ok) {
      if (useJsonMode && (res.status === 400 || res.status === 422)) continue;
      throw new AiCallError(
        kindForStatus(res.status),
        res.status,
        params.model,
      );
    }

    let payload: { choices?: Array<{ message?: { content?: string } }> };
    try {
      payload = await res.json();
    } catch {
      throw new AiCallError("invalid_json", res.status, params.model);
    }
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new AiCallError("empty", res.status, params.model);

    try {
      return extractJsonObject(content);
    } catch {
      throw new AiCallError("invalid_json", res.status, params.model);
    }
  }

  throw new AiCallError("bad_request", 400, params.model);
}

/** Plain-language explanation for the UI. Never includes the key. */
export function describeAiError(
  err: unknown,
  providerLabel: string,
  providerId?: string,
): string {
  const text = explainAiError(err, providerLabel, providerId);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function explainAiError(
  err: unknown,
  providerLabel: string,
  providerId?: string,
): string {
  if (!(err instanceof AiCallError)) {
    return err instanceof Error && err.message
      ? err.message
      : `${providerLabel} couldn't read this.`;
  }
  const code = err.status ? ` (${err.status})` : "";
  switch (err.kind) {
    case "auth":
      return `${providerLabel} didn't accept your key${code}. Check it in Settings → AI model.`;
    case "not_found":
      return `${providerLabel} doesn't know the model "${err.model ?? ""}"${code}. Pick another model in Settings → AI model.`;
    case "rate_limit":
      return `${providerLabel} says you're out of credit or over its rate limit${code}. Try again later.`;
    case "server":
      return `${providerLabel} is having problems right now${code}. Try again in a minute.`;
    case "network":
      return providerId === "ollama"
        ? "Couldn't reach Ollama on this computer. Is it running, and started with OLLAMA_ORIGINS set to this site's address?"
        : `Couldn't reach ${providerLabel}. Check your connection or the address.`;
    case "empty":
    case "invalid_json":
      return `${providerLabel} replied, but not with something Lapang can read. Try a stronger model.`;
    default:
      return `${providerLabel} couldn't process this request${code}. Try another model.`;
  }
}
