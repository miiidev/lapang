/**
 * "Bring your own model" providers. Every preset speaks the OpenAI-compatible
 * chat-completions API and allows direct browser calls (CORS checked Dec 2026),
 * so the user's key and brief go from their device straight to the provider.
 */

export const PROVIDER_IDS = [
  "openrouter",
  "openai",
  "gemini",
  "groq",
  "ollama",
  "custom",
] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderPreset {
  id: ProviderId;
  label: string;
  /** null = the user types the address (Custom). */
  baseUrl: string | null;
  needsKey: boolean;
  keyUrl: string | null;
  keyHint: string;
  modelPlaceholder: string;
}

export const PROVIDERS: Record<ProviderId, ProviderPreset> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
    keyUrl: "https://openrouter.ai/settings/keys",
    keyHint: "Get a key at openrouter.ai → Settings → Keys",
    modelPlaceholder: "e.g. openai/gpt-4.1-mini",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    needsKey: true,
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "Get a key at platform.openai.com → API keys",
    modelPlaceholder: "e.g. gpt-4.1-mini",
  },
  gemini: {
    id: "gemini",
    label: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    needsKey: true,
    keyUrl: "https://aistudio.google.com/apikey",
    keyHint: "Get a key at aistudio.google.com → Get API key",
    modelPlaceholder: "e.g. gemini-2.5-flash",
  },
  groq: {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    needsKey: true,
    keyUrl: "https://console.groq.com/keys",
    keyHint: "Get a key at console.groq.com → API Keys",
    modelPlaceholder: "e.g. llama-3.3-70b-versatile",
  },
  ollama: {
    id: "ollama",
    label: "Ollama",
    baseUrl: "http://localhost:11434/v1",
    needsKey: false,
    keyUrl: null,
    keyHint: "Runs on this computer. No key needed.",
    modelPlaceholder: "e.g. llama3.2",
  },
  custom: {
    id: "custom",
    label: "Custom",
    baseUrl: null,
    needsKey: false,
    keyUrl: null,
    keyHint: "Any OpenAI-compatible API. Leave the key empty if it needs none.",
    modelPlaceholder: "Model name",
  },
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https anywhere; plain http only for this computer (local model servers). */
export function isAllowedBaseUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
}

export interface Endpoint {
  baseUrl: string;
  headers: Record<string, string>;
}

export function providerBaseUrl(cfg: {
  provider: ProviderId;
  baseUrl?: string;
}): string {
  const preset = PROVIDERS[cfg.provider];
  const raw =
    cfg.provider === "ollama" || cfg.provider === "custom"
      ? cfg.baseUrl?.trim() || preset.baseUrl || ""
      : (preset.baseUrl ?? "");
  return raw.replace(/\/+$/, "");
}

export function resolveEndpoint(cfg: {
  provider: ProviderId;
  baseUrl?: string;
  apiKey?: string;
}): Endpoint {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const key = cfg.apiKey?.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  // Only OpenRouter accepts these in CORS preflight; OpenAI and Gemini reject unknown headers.
  if (cfg.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://lapang.app";
    headers["X-Title"] = "Lapang";
  }
  return { baseUrl: providerBaseUrl(cfg), headers };
}

/** Name used in sentences: "Custom" reads oddly, so it becomes "your AI server". */
export function providerName(id: ProviderId): string {
  return id === "custom" ? "your AI server" : PROVIDERS[id].label;
}
