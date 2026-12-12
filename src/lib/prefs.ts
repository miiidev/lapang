import { z } from "zod";
import { TimeStringSchema } from "@/lib/schedule/types";

/**
 * Device-level UI preferences (theme, reminders, focus defaults, onboarding).
 * These are presentation settings, not user data, so they live in localStorage
 * beside the existing animation preference rather than in the StorageRepository.
 */
export const PREFS_STORAGE_KEY = "lapang:v1:prefs";
export const PREFS_CHANGE_EVENT = "lapang:prefs-change";

export const ThemePrefSchema = z.enum(["light", "dark", "system"]);
export type ThemePref = z.infer<typeof ThemePrefSchema>;

export const LEAD_MINUTE_OPTIONS = [5, 10, 15] as const;

export const PrefsSchema = z.object({
  theme: ThemePrefSchema,
  reminders: z.object({
    enabled: z.boolean(),
    leadMinutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
    gapAlerts: z.boolean(),
    morningPlan: z.boolean(),
    quietStart: TimeStringSchema,
    quietEnd: TimeStringSchema,
  }),
  focus: z.object({
    wakeLock: z.boolean(),
    chime: z.boolean(),
    vibrate: z.boolean(),
  }),
  tourDone: z.boolean(),
});

export type Prefs = z.infer<typeof PrefsSchema>;

export const DEFAULT_PREFS: Prefs = {
  theme: "system",
  reminders: {
    enabled: false,
    leadMinutes: 10,
    gapAlerts: true,
    morningPlan: false,
    quietStart: "23:00",
    quietEnd: "07:00",
  },
  focus: {
    wakeLock: true,
    chime: true,
    vibrate: true,
  },
  tourDone: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses stored prefs, filling missing fields from defaults; any invalid value resets to defaults. */
export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return DEFAULT_PREFS;
  }
  if (!isRecord(json)) return DEFAULT_PREFS;

  const merged = {
    ...DEFAULT_PREFS,
    ...json,
    reminders: {
      ...DEFAULT_PREFS.reminders,
      ...(isRecord(json.reminders) ? json.reminders : {}),
    },
    focus: {
      ...DEFAULT_PREFS.focus,
      ...(isRecord(json.focus) ? json.focus : {}),
    },
  };

  const result = PrefsSchema.safeParse(merged);
  return result.success ? result.data : DEFAULT_PREFS;
}

let cachedRaw: string | null | undefined;
let cachedPrefs: Prefs = DEFAULT_PREFS;

/** Reads prefs from localStorage; returns a stable object while the stored string is unchanged. */
export function readPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
  } catch {
    return DEFAULT_PREFS;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedPrefs = parsePrefs(raw);
  }
  return cachedPrefs;
}

type PrefsPatch = {
  theme?: ThemePref;
  reminders?: Partial<Prefs["reminders"]>;
  focus?: Partial<Prefs["focus"]>;
  tourDone?: boolean;
};

/** Returns a new prefs object with the patch applied (no mutation). */
export function mergePrefs(base: Prefs, patch: PrefsPatch): Prefs {
  return {
    ...base,
    ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
    ...(patch.tourDone !== undefined ? { tourDone: patch.tourDone } : {}),
    reminders: { ...base.reminders, ...(patch.reminders ?? {}) },
    focus: { ...base.focus, ...(patch.focus ?? {}) },
  };
}

export function updatePrefs(patch: PrefsPatch): Prefs {
  const next = PrefsSchema.parse(mergePrefs(readPrefs(), patch));
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    console.error("Saving preferences failed:", error);
    throw new Error("Could not save your settings on this device.");
  }
  window.dispatchEvent(new Event(PREFS_CHANGE_EVENT));
  return next;
}

export function subscribePrefs(onChange: () => void): () => void {
  function onStorage(e: StorageEvent) {
    if (e.key === PREFS_STORAGE_KEY) onChange();
  }
  window.addEventListener(PREFS_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
