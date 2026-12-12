"use client";

import { useEffect } from "react";
import { usePrefs } from "@/lib/hooks/use-prefs";
import { applyTheme, resolveTheme } from "@/lib/theme";

/** Keeps <html data-theme> in sync with the saved preference and, for "system", the OS setting. */
export function ThemeController() {
  const { theme } = usePrefs();

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => applyTheme(resolveTheme(theme, media.matches));
    sync();
    if (theme !== "system") return;
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [theme]);

  return null;
}
