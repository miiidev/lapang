import { describe, expect, it, vi } from "vitest";
import { AiCallError, callChatJson, describeAiError } from "@/lib/ai/chatJson";
import {
  isAllowedBaseUrl,
  PROVIDERS,
  resolveEndpoint,
} from "@/lib/ai/providers";
import {
  DEFAULT_USER_AI_CONFIG,
  isOwnModelReady,
  parseUserAiConfig,
  UserAiConfig,
} from "@/lib/ai/userModel";
import {
  listProviderModels,
  readBriefWithAi,
  parseTimetableWithAi,
  testUserModel,
} from "@/lib/ai/runAi";
import { timetableResponseToResult } from "@/lib/ai/timetablePipeline";

type FetchArgs = [string, RequestInit | undefined];
type FetchFn = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function chatReply(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

const OPENAI: UserAiConfig = {
  ...DEFAULT_USER_AI_CONFIG,
  enabled: true,
  provider: "openai",
  model: "gpt-4.1-mini",
  apiKey: "sk-test-123",
};

const BRIEF = "Assignment brief. ".repeat(20);
const BRIEF_JSON = JSON.stringify({
  title: "CSC302 Proposal",
  deliverables: [{ name: "Report", due_date: "2026-12-20" }],
  steps: [{ title: "Draft methodology", est_hours: 2 }],
});

describe("providers", () => {
  it("offers the six providers", () => {
    expect(Object.keys(PROVIDERS)).toEqual([
      "openrouter",
      "openai",
      "gemini",
      "groq",
      "ollama",
      "custom",
    ]);
  });

  it("allows https anywhere but plain http only for this computer", () => {
    expect(isAllowedBaseUrl("https://api.example.com/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://localhost:11434/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://127.0.0.1:1234/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://192.168.1.5:11434/v1")).toBe(false);
    expect(isAllowedBaseUrl("ftp://x.com")).toBe(false);
    expect(isAllowedBaseUrl("not a url")).toBe(false);
  });

  it("only sends OpenRouter's attribution headers to OpenRouter (others reject them in CORS)", () => {
    const or = resolveEndpoint({ ...OPENAI, provider: "openrouter" });
    expect(or.headers["X-Title"]).toBe("Lapang");
    const oa = resolveEndpoint(OPENAI);
    expect(oa.baseUrl).toBe("https://api.openai.com/v1");
    expect(Object.keys(oa.headers).sort()).toEqual([
      "Authorization",
      "Content-Type",
    ]);
    expect(oa.headers.Authorization).toBe("Bearer sk-test-123");
  });

  it("uses the typed address for Custom and trims a trailing slash", () => {
    const ep = resolveEndpoint({
      ...OPENAI,
      provider: "custom",
      baseUrl: "https://llm.example.com/v1/",
    });
    expect(ep.baseUrl).toBe("https://llm.example.com/v1");
  });

  it("sends no Authorization header when there is no key (Ollama)", () => {
    const ep = resolveEndpoint({ ...OPENAI, provider: "ollama", apiKey: "" });
    expect(ep.baseUrl).toBe("http://localhost:11434/v1");
    expect(ep.headers.Authorization).toBeUndefined();
  });
});

describe("user AI config", () => {
  it("falls back to defaults for missing or broken data", () => {
    expect(parseUserAiConfig(null)).toEqual(DEFAULT_USER_AI_CONFIG);
    expect(parseUserAiConfig("{oops")).toEqual(DEFAULT_USER_AI_CONFIG);
    expect(parseUserAiConfig(JSON.stringify({ provider: "nope" }))).toEqual(
      DEFAULT_USER_AI_CONFIG,
    );
  });

  it("rejects model names longer than a saved plan can record", () => {
    const long = JSON.stringify({ ...OPENAI, model: "m".repeat(121) });
    expect(parseUserAiConfig(long)).toEqual(DEFAULT_USER_AI_CONFIG);
  });

  it("keeps a valid stored config", () => {
    expect(parseUserAiConfig(JSON.stringify(OPENAI))).toEqual(OPENAI);
  });

  it("is only ready with a model, a key when needed, and a safe address", () => {
    expect(isOwnModelReady(OPENAI)).toBe(true);
    expect(isOwnModelReady({ ...OPENAI, enabled: false })).toBe(false);
    expect(isOwnModelReady({ ...OPENAI, apiKey: "" })).toBe(false);
    expect(isOwnModelReady({ ...OPENAI, model: "" })).toBe(false);
    expect(isOwnModelReady({ ...OPENAI, provider: "ollama", apiKey: "" })).toBe(
      true,
    );
    expect(
      isOwnModelReady({
        ...OPENAI,
        provider: "custom",
        baseUrl: "http://10.0.0.2/v1",
      }),
    ).toBe(false);
  });
});

describe("callChatJson", () => {
  const ep = resolveEndpoint(OPENAI);
  const base = {
    ...ep,
    model: "m",
    systemPrompt: "sys",
    userContent: "hi",
  };

  it("retries without JSON mode when the provider rejects it", async () => {
    const fetchImpl = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(jsonResponse({ error: "no json mode" }, 400))
      .mockResolvedValueOnce(chatReply('{"ok":true}'));
    const out = await callChatJson({ ...base, fetchImpl });
    expect(out).toEqual({ ok: true });
    const second = JSON.parse(String(fetchImpl.mock.calls[1][1]?.body));
    expect(second.response_format).toBeUndefined();
  });

  it("turns HTTP failures into typed errors", async () => {
    const cases: Array<[number, AiCallError["kind"]]> = [
      [401, "auth"],
      [403, "auth"],
      [404, "not_found"],
      [429, "rate_limit"],
      [500, "server"],
    ];
    for (const [status, kind] of cases) {
      const fetchImpl = vi.fn(async () => jsonResponse({}, status));
      await expect(callChatJson({ ...base, fetchImpl })).rejects.toMatchObject({
        kind,
        status,
      });
    }
  });

  it("reports unreachable providers as network errors", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(callChatJson({ ...base, fetchImpl })).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("explains errors in plain words without echoing the key", () => {
    const msg = describeAiError(new AiCallError("auth", 401), "OpenAI");
    expect(msg).toContain("OpenAI");
    expect(msg).toContain("key");
    expect(msg).not.toContain("sk-");
    expect(
      describeAiError(new AiCallError("network"), "Ollama", "ollama"),
    ).toContain("OLLAMA_ORIGINS");
  });
});

describe("readBriefWithAi", () => {
  it("sends the brief straight to the user's provider, not Lapang's server", async () => {
    const fetchImpl = vi.fn(async () => chatReply(BRIEF_JSON));
    const out = await readBriefWithAi({
      brief: BRIEF,
      today: "2026-12-13",
      config: OPENAI,
      fetchImpl,
    });
    expect(out.via).toBe("own");
    expect(out.draft.data.model).toBe("gpt-4.1-mini");
    const [url] = fetchImpl.mock.calls[0] as unknown as FetchArgs;
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
  });

  it("uses Lapang's server when no own model is set, or when asked to", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ draft: { title: "x", data: {} } }),
    );
    for (const [config, useLapang] of [
      [DEFAULT_USER_AI_CONFIG, false],
      [OPENAI, true],
    ] as const) {
      fetchImpl.mockClear();
      const out = await readBriefWithAi({
        brief: BRIEF,
        today: "2026-12-13",
        config,
        useLapang,
        fetchImpl,
      });
      expect(out.via).toBe("lapang");
      const [url, init] = fetchImpl.mock.calls[0] as unknown as FetchArgs;
      expect(url).toBe("/api/plan");
      expect(String(init?.body)).not.toContain("sk-test-123");
    }
  });

  it("does not silently fall back to Lapang when the user's model fails", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 401));
    await expect(
      readBriefWithAi({
        brief: BRIEF,
        today: "2026-12-13",
        config: OPENAI,
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(AiCallError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("parseTimetableWithAi", () => {
  const reply = JSON.stringify({
    classes: [{ name: "CSC302 SE", day: 0, start: "09:00", end: "11:00" }],
  });

  it("reads timetable text with the user's model", async () => {
    const fetchImpl = vi.fn(async () => chatReply(reply));
    const out = await parseTimetableWithAi({
      input: { text: "CSC302 Mon 9-11" },
      config: OPENAI,
      fetchImpl,
    });
    expect(out.via).toBe("own");
    expect(out.result.classes[0]).toMatchObject({
      day: 0,
      start: "09:00",
      end: "11:00",
    });
  });

  it("sends screenshots to Lapang when the user's model cannot read images", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ classes: [], warnings: [], source: "ai" }),
    );
    const out = await parseTimetableWithAi({
      input: { imageDataUrl: "data:image/png;base64,AAAA" },
      config: { ...OPENAI, imageSupport: "no" },
      fetchImpl,
    });
    expect(out.via).toBe("lapang");
    expect((fetchImpl.mock.calls[0] as unknown as FetchArgs)[0]).toBe(
      "/api/timetable/parse",
    );
  });
});

describe("timetableResponseToResult", () => {
  it("snaps times, drops invalid slots and keeps warnings", () => {
    const res = timetableResponseToResult({
      classes: [
        { name: "A", day: 1, start: "09:07", end: "10:53" },
        { name: "B", day: 2, start: "25:00", end: "26:00" },
        { name: "C", day: 3, start: "11:00", end: "10:00" },
      ],
      warnings: ["blurry"],
    });
    expect(res.classes).toHaveLength(1);
    expect(res.classes[0]).toMatchObject({ start: "09:00", end: "11:00" });
    expect(res.warnings).toEqual(["blurry"]);
    expect(res.source).toBe("ai");
  });
});

describe("testUserModel and listProviderModels", () => {
  it("reports a working connection and whether images are supported", async () => {
    const fetchImpl = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(chatReply('{"ok":true}'))
      .mockResolvedValueOnce(jsonResponse({ error: "no images" }, 400))
      .mockResolvedValueOnce(jsonResponse({ error: "no images" }, 400));
    const res = await testUserModel(OPENAI, fetchImpl);
    expect(res).toEqual({ ok: true, imageSupport: "no" });
  });

  it("returns the provider's error when the text check fails", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 401));
    const res = await testUserModel(OPENAI, fetchImpl);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("key");
  });

  it("lists model ids sorted, without Gemini's models/ prefix", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        data: [{ id: "models/gemini-b" }, { id: "models/gemini-a" }],
      }),
    );
    const ids = await listProviderModels(
      { ...OPENAI, provider: "gemini" },
      fetchImpl,
    );
    expect(ids).toEqual(["gemini-a", "gemini-b"]);
    const [url] = fetchImpl.mock.calls[0] as unknown as FetchArgs;
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/models",
    );
  });
});
