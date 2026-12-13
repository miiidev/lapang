import { PREFS_STORAGE_KEY, ThemePref } from "@/lib/prefs";

export type ResolvedTheme = "light" | "dark";

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#F5FBF7",
  dark: "#121416",
};

export function resolveTheme(
  pref: ThemePref,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return pref;
}

/** Applies the resolved theme to <html> and the browser chrome colour. */
export function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", THEME_COLORS[theme]));
}

/**
 * Inline <head> script that applies the stored theme before first paint, so
 * dark-mode users never see a white flash. Kept tiny and dependency-free.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t="system";var r=localStorage.getItem(${JSON.stringify(
  PREFS_STORAGE_KEY,
)});if(r){var p=JSON.parse(r);if(p&&(p.theme==="light"||p.theme==="dark"||p.theme==="system"))t=p.theme;}var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.dataset.theme=d?"dark":"light";e.style.colorScheme=d?"dark":"light";}catch(_){}})();`;
