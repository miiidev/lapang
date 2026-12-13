"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Monitor, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import { usePrefs } from "@/lib/hooks/use-prefs";
import {
  LEAD_MINUTE_OPTIONS,
  Prefs,
  ThemePref,
  updatePrefs,
} from "@/lib/prefs";

type PrefsPatch = Parameters<typeof updatePrefs>[0];

function save(patch: PrefsPatch) {
  try {
    updatePrefs(patch);
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : "Could not save setting",
    );
  }
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
        checked ? "bg-teal" : "bg-line-strong"
      }`}
    >
      <span
        className={`block h-4.5 w-4.5 rounded-full bg-surface transition-transform ${
          checked ? "translate-x-5.5" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-ink">{title}</p>
        {hint && <p className="text-[11px] text-ink-subtle">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
      {children}
    </h2>
  );
}

const THEMES: Array<{ value: ThemePref; label: string; Icon: typeof Sun }> = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

function ThemePreview({ value }: { value: ThemePref }) {
  const light = (
    <span className="flex h-full flex-1 flex-col gap-1.5 bg-[#F5FBF7] p-1.5">
      <span className="h-4 rounded bg-[#FFFFFF]" />
      <span className="h-2.5 rounded bg-[#12B886]" />
    </span>
  );
  const dark = (
    <span className="flex h-full flex-1 flex-col gap-1.5 bg-[#0B1511] p-1.5">
      <span className="h-4 rounded bg-[#122019]" />
      <span className="h-2.5 rounded bg-[#34D399]" />
    </span>
  );
  return (
    <span
      className="flex h-14 w-full overflow-hidden rounded-lg border border-line"
      aria-hidden="true"
    >
      {value !== "dark" && light}
      {value !== "light" && dark}
    </span>
  );
}

export function AppearanceSection() {
  const { theme } = usePrefs();
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <SectionTitle>Appearance</SectionTitle>
      <div
        role="radiogroup"
        aria-label="Theme"
        className="grid grid-cols-3 gap-2"
      >
        {THEMES.map(({ value, label, Icon }) => {
          const active = theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => save({ theme: value })}
              className={`pressable flex cursor-pointer flex-col items-center gap-2 rounded-[14px] bg-surface p-2.5 ${
                active
                  ? "border-[1.5px] border-teal"
                  : "border border-line hover:bg-muted"
              }`}
            >
              <ThemePreview value={value} />
              <span
                className={`flex items-center gap-1.5 text-xs font-bold ${
                  active ? "text-teal-dark" : "text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function subscribePermission(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 2_000);
  return () => window.clearInterval(id);
}

function readPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined"
    ? "unsupported"
    : Notification.permission;
}

async function sendTest() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const title = "Lapang reminders are on";
    const body = "You'll get a nudge before each session.";
    if (reg) await reg.showNotification(title, { body, icon: "/icon.svg" });
    else new Notification(title, { body, icon: "/icon.svg" });
  } catch (error) {
    console.error("Test notification failed:", error);
    toast.error("Could not show a notification on this device.");
  }
}

export function RemindersSection() {
  const { reminders } = usePrefs();
  const permission = useSyncExternalStore(
    subscribePermission,
    readPermission,
    () => "default" as const,
  );

  async function toggleEnabled() {
    if (reminders.enabled) {
      save({ reminders: { enabled: false } });
      return;
    }
    if (permission === "unsupported") {
      toast.error("This browser doesn't support notifications.");
      return;
    }
    const result =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (result !== "granted") {
      toast.info(
        "Allow notifications in your browser settings to get reminders.",
      );
      return;
    }
    save({ reminders: { enabled: true } });
    void sendTest();
  }

  const set = (patch: Partial<Prefs["reminders"]>) =>
    save({ reminders: patch });

  return (
    <section className="space-y-1 rounded-2xl border border-line bg-surface p-4">
      <SectionTitle>Reminders</SectionTitle>
      <Row title="Session reminders" hint="Notify before each planned session">
        <Switch
          label="Session reminders"
          checked={reminders.enabled}
          onChange={() => void toggleEnabled()}
        />
      </Row>
      {reminders.enabled && (
        <>
          <Row title="Remind me">
            <div
              role="radiogroup"
              aria-label="Lead time"
              className="flex gap-1.5"
            >
              {LEAD_MINUTE_OPTIONS.map((m) => {
                const active = reminders.leadMinutes === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => set({ leadMinutes: m })}
                    className={`min-h-[36px] cursor-pointer rounded-lg border px-2.5 font-mono text-xs font-bold ${
                      active
                        ? "border-teal bg-teal text-on-brand"
                        : "border-line-strong bg-surface text-ink hover:bg-muted"
                    }`}
                  >
                    {m}m
                  </button>
                );
              })}
            </div>
          </Row>
          <Row title="Gap alerts" hint="When a free gap of 30m+ opens today">
            <Switch
              label="Gap alerts"
              checked={reminders.gapAlerts}
              onChange={() => set({ gapAlerts: !reminders.gapAlerts })}
            />
          </Row>
          <Row title="Morning plan · 8:00 AM">
            <Switch
              label="Morning plan"
              checked={reminders.morningPlan}
              onChange={() => set({ morningPlan: !reminders.morningPlan })}
            />
          </Row>
          <Row title="Quiet hours" hint="No reminders in this window">
            <div className="flex items-center gap-1.5 font-mono text-xs">
              <input
                type="time"
                aria-label="Quiet hours start"
                value={reminders.quietStart}
                onChange={(e) =>
                  e.target.value && set({ quietStart: e.target.value })
                }
                className="rounded-lg border border-line bg-canvas px-2 py-1.5 text-ink"
              />
              <span className="text-ink-subtle">–</span>
              <input
                type="time"
                aria-label="Quiet hours end"
                value={reminders.quietEnd}
                onChange={(e) =>
                  e.target.value && set({ quietEnd: e.target.value })
                }
                className="rounded-lg border border-line bg-canvas px-2 py-1.5 text-ink"
              />
            </div>
          </Row>
        </>
      )}
      <p className="flex items-center gap-1.5 pt-2 text-[11px] text-ink-subtle">
        {permission === "granted" ? (
          <>
            <CheckCircle2 className="h-3.5 w-3.5 text-teal-dark" />
            Notifications allowed in this browser · delivered while Lapang is
            open or in the background
          </>
        ) : permission === "denied" ? (
          "Notifications are blocked — allow them in your browser's site settings."
        ) : permission === "unsupported" ? (
          "This browser doesn't support notifications."
        ) : (
          "You'll be asked for notification permission when you turn this on."
        )}
      </p>
    </section>
  );
}

export function FocusSection() {
  const { focus } = usePrefs();
  const router = useRouter();
  const set = (patch: Partial<Prefs["focus"]>) => save({ focus: patch });

  return (
    <section className="space-y-1 rounded-2xl border border-line bg-surface p-4">
      <SectionTitle>Focus</SectionTitle>
      <Row title="Keep screen awake" hint="During a running focus session">
        <Switch
          label="Keep screen awake"
          checked={focus.wakeLock}
          onChange={() => set({ wakeLock: !focus.wakeLock })}
        />
      </Row>
      <Row title="End chime">
        <Switch
          label="End chime"
          checked={focus.chime}
          onChange={() => set({ chime: !focus.chime })}
        />
      </Row>
      <Row title="Vibrate on finish" hint="Android & supported devices">
        <Switch
          label="Vibrate on finish"
          checked={focus.vibrate}
          onChange={() => set({ vibrate: !focus.vibrate })}
        />
      </Row>
      <div className="border-t border-line pt-3 text-center">
        <button
          type="button"
          onClick={() => {
            save({ tourDone: false });
            router.push("/");
          }}
          className="cursor-pointer text-xs font-bold text-teal-dark hover:text-teal-dark"
        >
          Replay app tour
        </button>
      </div>
    </section>
  );
}
