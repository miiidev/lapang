import { z } from "zod";
import {
  isAllowedBaseUrl,
  PROVIDER_IDS,
  PROVIDERS,
  providerBaseUrl,
} from "@/lib/ai/providers";

/**
 * The user's own AI model ("bring your own key"). Device-only: kept in
 * localStorage when "remember" is on, otherwise in sessionStorage (gone when
 * the tab closes). Never synced to the account, never sent to Lapang's server.
 */
export const USER_AI_STORAGE_KEY = "lapang:v1:ai_model";
export const USER_AI_CHANGE_EVENT = "lapang:ai-model-change";

export const UserAiConfigSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(PROVIDER_IDS),
  baseUrl: z.string().trim().max(300),
  // Same cap as PlanData.model, which records the model that read the brief.
  model: z.string().trim().max(120),
  apiKey: z.string().trim().max(500),
  remember: z.boolean(),
  imageSupport: z.enum(["yes", "no", "unknown"]),
});

export type UserAiConfig = z.infer<typeof UserAiConfigSchema>;

export const DEFAULT_USER_AI_CONFIG: UserAiConfig = {
  enabled: false,
  provider: "openrouter",
  baseUrl: "",
  model: "",
  apiKey: "",
  remember: true,
  imageSupport: "unknown",
};

export function parseUserAiConfig(raw: string | null): UserAiConfig {
  if (!raw) return DEFAULT_USER_AI_CONFIG;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return DEFAULT_USER_AI_CONFIG;
  }
  if (typeof json !== "object" || json === null) return DEFAULT_USER_AI_CONFIG;
  const result = UserAiConfigSchema.safeParse({
    ...DEFAULT_USER_AI_CONFIG,
    ...json,
  });
  return result.success ? result.data : DEFAULT_USER_AI_CONFIG;
}

/** True when the user's model should be used instead of Lapang's AI. */
export function isOwnModelReady(cfg: UserAiConfig): boolean {
  if (!cfg.enabled || !cfg.model.trim()) return false;
  if (PROVIDERS[cfg.provider].needsKey && !cfg.apiKey.trim()) return false;
  return isAllowedBaseUrl(providerBaseUrl(cfg));
}

function storages(): { local: Storage; session: Storage } | null {
  if (typeof window === "undefined") return null;
  try {
    return { local: window.localStorage, session: window.sessionStorage };
  } catch {
    return null;
  }
}

let cachedRaw: string | null | undefined;
let cachedConfig: UserAiConfig = DEFAULT_USER_AI_CONFIG;

/** Reads the config; returns a stable object while the stored string is unchanged. */
export function readUserAiConfig(): UserAiConfig {
  const s = storages();
  if (!s) return DEFAULT_USER_AI_CONFIG;
  let raw: string | null = null;
  try {
    raw =
      s.session.getItem(USER_AI_STORAGE_KEY) ??
      s.local.getItem(USER_AI_STORAGE_KEY);
  } catch {
    return DEFAULT_USER_AI_CONFIG;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedConfig = parseUserAiConfig(raw);
  }
  return cachedConfig;
}

export function saveUserAiConfig(next: UserAiConfig): UserAiConfig {
  const valid = UserAiConfigSchema.parse(next);
  const s = storages();
  if (!s) throw new Error("Settings can't be saved in this browser.");
  const raw = JSON.stringify(valid);
  try {
    if (valid.remember) {
      s.local.setItem(USER_AI_STORAGE_KEY, raw);
      s.session.removeItem(USER_AI_STORAGE_KEY);
    } else {
      s.session.setItem(USER_AI_STORAGE_KEY, raw);
      s.local.removeItem(USER_AI_STORAGE_KEY);
    }
  } catch {
    throw new Error("Could not save your AI model on this device.");
  }
  window.dispatchEvent(new Event(USER_AI_CHANGE_EVENT));
  return valid;
}

/** Forgets the key and goes back to Lapang's AI (keeps nothing secret behind). */
export function clearUserAiConfig(): void {
  const s = storages();
  if (!s) return;
  try {
    s.local.removeItem(USER_AI_STORAGE_KEY);
    s.session.removeItem(USER_AI_STORAGE_KEY);
  } catch {
    // Storage blocked: nothing was saved, so nothing to clear.
  }
  window.dispatchEvent(new Event(USER_AI_CHANGE_EVENT));
}

export function subscribeUserAiConfig(onChange: () => void): () => void {
  function onStorage(e: StorageEvent) {
    if (e.key === USER_AI_STORAGE_KEY) onChange();
  }
  window.addEventListener(USER_AI_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(USER_AI_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
