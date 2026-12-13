"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_USER_AI_CONFIG,
  readUserAiConfig,
  subscribeUserAiConfig,
  UserAiConfig,
} from "@/lib/ai/userModel";

/** The user's own AI model settings (device-only), live across tabs. */
export function useUserAiConfig(): UserAiConfig {
  return useSyncExternalStore(
    subscribeUserAiConfig,
    readUserAiConfig,
    () => DEFAULT_USER_AI_CONFIG,
  );
}

const noopSubscribe = () => () => {};

/** False during server render and hydration, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
