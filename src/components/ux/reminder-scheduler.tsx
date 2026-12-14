"use client";

import { useEffect } from "react";
import { useLapang } from "@/components/providers/lapang-provider";
import { usePrefs } from "@/lib/hooks/use-prefs";
import { computeReminders, PlannedReminder } from "@/lib/reminders/plan";

const SHOWN_KEY = "lapang:v1:reminders_shown";
const SNOOZE_KEY = "lapang:v1:reminders_snoozed";
const HORIZON_MS = 12 * 60 * 60 * 1000;
const RESCHEDULE_MS = 15 * 60 * 1000;
const MAX_SHOWN_IDS = 200;
const SNOOZE_MS = 10 * 60 * 1000;

interface ActionNotificationOptions extends NotificationOptions {
  actions?: Array<{ action: string; title: string }>;
}

function readShown(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(SHOWN_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((x) => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function markShown(id: string) {
  const next = [...readShown().filter((x) => x !== id), id].slice(
    -MAX_SHOWN_IDS,
  );
  window.localStorage.setItem(SHOWN_KEY, JSON.stringify(next));
}

function isReminder(x: unknown): x is PlannedReminder {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.fireAt === "number" &&
    typeof r.title === "string" &&
    typeof r.body === "string" &&
    typeof r.url === "string" &&
    r.url.startsWith("/") &&
    !r.url.startsWith("//")
  );
}

/** Snoozes are persisted so they survive rescheduling, re-renders and reloads. */
function readSnoozes(nowMs: number): PlannedReminder[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(SNOOZE_KEY) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter(isReminder).filter((r) => r.fireAt > nowMs - 60_000)
      : [];
  } catch {
    return [];
  }
}

function addSnooze(reminder: PlannedReminder) {
  const next = [
    ...readSnoozes(Date.now()).filter((r) => r.id !== reminder.id),
    reminder,
  ];
  window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
}

function actionsFor(r: PlannedReminder): ActionNotificationOptions["actions"] {
  if (r.kind === "session") {
    return [
      { action: "open", title: "Start focus" },
      { action: "snooze", title: "Snooze 10 min" },
    ];
  }
  if (r.kind === "gap") return [{ action: "open", title: "Pull it in" }];
  return [];
}

async function showReminder(r: PlannedReminder) {
  // Re-check at fire time and claim it first, so several open tabs show it once
  if (readShown().includes(r.id)) return;
  markShown(r.id);
  const options: ActionNotificationOptions = {
    body: r.body,
    tag: r.id,
    icon: "/icon.svg",
    data: { url: r.url, reminder: r },
    actions: actionsFor(r),
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(r.title, options);
    } else {
      new Notification(r.title, { body: r.body, tag: r.id, icon: "/icon.svg" });
    }
  } catch (error) {
    console.error("Showing reminder failed:", error);
  }
}

/**
 * Delivers local session / gap / morning reminders while Lapang is open or in a
 * background tab. Renders nothing. Push delivery when fully closed needs a server.
 */
export function ReminderScheduler() {
  const prefs = usePrefs();
  const { plans, timetableEnv } = useLapang();

  useEffect(() => {
    if (!prefs.reminders.enabled) return;
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }

    let timers: number[] = [];

    const schedule = () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers = [];
      const nowMs = Date.now();
      const shown = new Set(readShown());
      const upcoming = [
        ...computeReminders({
          plans,
          prefs,
          nowMs,
          horizonMs: HORIZON_MS,
          timetable: timetableEnv?.data,
        }),
        ...readSnoozes(nowMs),
      ].filter((r) => !shown.has(r.id));
      for (const r of upcoming) {
        timers.push(
          window.setTimeout(() => void showReminder(r), r.fireAt - nowMs),
        );
      }
    };

    const onMessage = (e: MessageEvent) => {
      const msg = e.data as { type?: string; reminder?: unknown };
      if (msg?.type !== "lapang:snooze" || !isReminder(msg.reminder)) return;
      const base = msg.reminder.id.replace(/:snooze:\d+$/, "");
      const fireAt = Date.now() + SNOOZE_MS;
      addSnooze({
        ...msg.reminder,
        id: `${base}:snooze:${Math.round(fireAt / 60_000)}`,
        fireAt,
      });
      schedule();
    };

    schedule();
    const interval = window.setInterval(schedule, RESCHEDULE_MS);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(interval);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [plans, prefs, timetableEnv]);

  return null;
}
