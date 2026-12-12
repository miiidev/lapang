"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_PREFS, Prefs, readPrefs, subscribePrefs } from "@/lib/prefs";

/** Live device preferences; re-renders on change in this tab or any other tab. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, readPrefs, () => DEFAULT_PREFS);
}
