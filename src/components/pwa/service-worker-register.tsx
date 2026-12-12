"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js (offline app shell, share target, notification clicks).
 * Skipped in development so Turbopack HMR is never served from a stale cache.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(
        `/sw.js?v=${encodeURIComponent(process.env.NEXT_PUBLIC_BUILD_ID ?? "dev")}`,
        { scope: "/", updateViaCache: "none" },
      )
      .catch((error: unknown) => {
        console.error("Service worker registration failed:", error);
      });
  }, []);

  return null;
}
