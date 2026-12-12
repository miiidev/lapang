"use client";

import { Eye, Vibrate, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { usePrefs } from "@/lib/hooks/use-prefs";
import { Prefs, updatePrefs } from "@/lib/prefs";

const TOGGLES: Array<{
  key: keyof Prefs["focus"];
  label: string;
  Icon: typeof Eye;
  supported: () => boolean;
}> = [
  {
    key: "wakeLock",
    label: "Awake",
    Icon: Eye,
    supported: () => "wakeLock" in navigator,
  },
  { key: "chime", label: "Sound", Icon: Volume2, supported: () => true },
  {
    key: "vibrate",
    label: "Vibrate",
    Icon: Vibrate,
    supported: () => "vibrate" in navigator,
  },
];

/** Screen-awake / sound / vibrate switches; saved as device defaults for every session. */
export function FocusToggles() {
  const { focus } = usePrefs();

  function toggle(key: keyof Prefs["focus"]) {
    try {
      updatePrefs({ focus: { [key]: !focus[key] } });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save setting",
      );
    }
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {TOGGLES.map(({ key, label, Icon, supported }) => {
        const on = focus[key];
        const available = typeof navigator === "undefined" || supported();
        return (
          <button
            key={key}
            type="button"
            role="switch"
            aria-checked={on}
            disabled={!available}
            title={available ? undefined : "Not supported on this device"}
            onClick={() => toggle(key)}
            className={`pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
              on
                ? "border-teal-tint bg-teal-soft text-teal-dark"
                : "border-line bg-surface text-ink-subtle"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
