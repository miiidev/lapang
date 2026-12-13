"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Cloud,
  Download,
  HardDrive,
  LogIn,
  LogOut,
  MonitorSmartphone,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import {
  AppearanceSection,
  FocusSection,
  RemindersSection,
} from "@/components/settings/prefs-sections";
import { AiModelSettingsLink } from "@/components/ai/ai-model-ui";
import { getTodayMY } from "@/lib/dates";
import {
  exportBackup,
  getBackupFilename,
  importBackup,
} from "@/lib/storage/backup";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const ANIM_PREF_KEY = "lapang:v1:animations";

export default function SettingsPage() {
  const {
    repo,
    session,
    plans,
    timetableEnv,
    isSyncingAuth,
    refresh,
    signInWithGoogle,
    signOut,
    loadSampleSemester,
    clearAllData,
  } = useLapang();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [animationsOn, setAnimationsOn] = useState<boolean>(true);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  useEffect(() => {
    const savedAnim = window.localStorage.getItem(ANIM_PREF_KEY);
    const enabled = savedAnim !== "off";
    document.documentElement.dataset.animations = enabled ? "on" : "off";
    Promise.resolve().then(() => setAnimationsOn(enabled));

    function onBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  }, []);

  function toggleAnimations() {
    const next = !animationsOn;
    setAnimationsOn(next);
    window.localStorage.setItem(ANIM_PREF_KEY, next ? "on" : "off");
    document.documentElement.dataset.animations = next ? "on" : "off";
  }

  async function handleGoogleSignIn() {
    try {
      const migrated = await signInWithGoogle();
      if (migrated.migratedPlans > 0 || migrated.migratedTimetable) {
        toast.success(
          `Signed in & synced ${migrated.migratedPlans} local plan(s) to Cloud Firestore`,
        );
      } else {
        toast.success("Signed in — Cloud Firestore sync is active");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not sign in with Google",
      );
    }
  }

  async function handleSignOut() {
    try {
      await signOut();
      toast.success("Signed out — switched back to local-first mode");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sign out failed");
    }
  }

  async function handleInstallPwa() {
    if (!installPrompt) {
      toast.info(
        "Use your browser's 'Install Lapang' icon in the address bar, or 'Share → Add to Home Screen' on iOS.",
      );
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
      toast.success("Installed Lapang app");
    }
  }

  async function handleExport() {
    try {
      const backup = await exportBackup(repo);
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = getBackupFilename(getTodayMY());
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exported backup JSON");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw = await file.text();
      const res = await importBackup(repo, raw);
      await refresh();
      toast.success(
        `Restored ${res.restoredPlans} plan(s)${res.hasTimetable ? " + timetable" : ""}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid backup file");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
          SETTINGS &amp; DATA
        </p>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
          Sync &amp; Portability
        </h1>
      </div>

      {/* Firebase Cloud Sync Card */}
      <section className="rounded-2xl border-[1.5px] border-teal bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
            {session.mode === "firebase" ? (
              <Cloud className="h-4 w-4 text-teal-dark" />
            ) : (
              <HardDrive className="h-4 w-4 text-teal-dark" />
            )}
            {session.mode === "firebase"
              ? "Firebase Cloud Sync Active"
              : "Local-First Storage"}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
              session.mode === "firebase"
                ? "bg-teal-soft text-teal-dark"
                : "bg-muted text-ink-secondary"
            }`}
          >
            {session.mode === "firebase" ? "Cloud Synced" : "Local Only"}
          </span>
        </div>

        {session.mode === "firebase" && session.user ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-ink-secondary">
              Signed in as{" "}
              <strong className="text-ink">
                {session.user.displayName ??
                  session.user.email ??
                  "Google User"}
              </strong>
              {session.user.email ? ` (${session.user.email})` : ""}. Your{" "}
              {timetableEnv?.data.classes.length ?? 0} classes and{" "}
              {plans.length} plan(s) sync automatically across laptop and phone.
            </p>
            <button
              type="button"
              disabled={isSyncingAuth}
              onClick={handleSignOut}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-muted disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5 text-ink-secondary" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-ink-secondary">
              {timetableEnv?.data.classes.length ?? 0} weekly classes and{" "}
              {plans.length} plan(s) are currently saved on this device.{" "}
              {session.cloudSyncConfigured
                ? "Sign in with Google to sync across your laptop and phone—your local data migrates automatically."
                : "Add your NEXT_PUBLIC_FIREBASE_* keys to .env.local to activate free Google Sign-In + Firestore sync."}
            </p>
            <button
              type="button"
              disabled={isSyncingAuth || !session.cloudSyncConfigured}
              onClick={handleGoogleSignIn}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-teal px-4 py-2.5 text-xs font-bold text-on-brand transition-colors hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {isSyncingAuth
                ? "Connecting Google account..."
                : session.cloudSyncConfigured
                  ? "Sign in with Google to sync"
                  : "Add Firebase keys in .env.local to enable sync"}
            </button>
          </div>
        )}
      </section>

      {/* Desktop & Mobile Standalone PWA Install Card */}
      <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0 text-teal-dark" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink">
                Install Lapang as an App
              </p>
              <p className="text-xs text-ink-secondary">
                Run in a standalone window on Windows, macOS, Android, or iOS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallPwa}
            className="shrink-0 cursor-pointer rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:bg-muted"
          >
            Install app
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-3">
          <div>
            <p className="text-xs font-semibold text-ink">Interface motion</p>
            <p className="text-[11px] text-ink-subtle">
              Subtle transitions (&lt;250ms, GPU-composited)
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={animationsOn}
            onClick={toggleAnimations}
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
              animationsOn ? "bg-teal" : "bg-line-strong"
            }`}
          >
            <span
              className={`block h-4.5 w-4.5 rounded-full bg-surface transition-transform ${
                animationsOn ? "translate-x-5.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      <AiModelSettingsLink />
      <AppearanceSection />
      <RemindersSection />
      <FocusSection />

      {/* Backup & Demo Actions */}
      <section className="rounded-2xl border border-line bg-surface p-4 space-y-2.5">
        <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
          Backup &amp; Demo Data
        </h2>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 py-2.5 text-xs font-bold text-ink hover:bg-muted"
          >
            <Download className="h-4 w-4 text-teal-dark" />
            Export JSON backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 py-2.5 text-xs font-bold text-ink hover:bg-muted"
          >
            <Upload className="h-4 w-4 text-teal-dark" />
            Restore JSON backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={async () => {
            await loadSampleSemester();
            toast.success("Loaded sample Malaysian semester");
          }}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-teal-soft px-4 py-2.5 text-xs font-bold text-teal-dark"
        >
          <Sparkles className="h-4 w-4 text-teal-dark" />
          Load sample semester
        </button>
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-danger-border bg-danger-bg p-4 space-y-2.5">
        <h2 className="font-mono text-[11px] font-bold tracking-widest text-danger-ink uppercase">
          Reset {session.mode === "firebase" ? "Synced" : "Local"} Data
        </h2>
        <p className="text-xs text-danger-ink">
          Clears all classes and assignment plans in your current{" "}
          {session.mode === "firebase" ? "cloud account" : "browser"}. Export a
          JSON backup first if you want to keep a copy.
        </p>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-danger px-4 py-2 text-xs font-bold text-on-brand"
          >
            <Trash2 className="h-4 w-4" />
            Clear all data
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await clearAllData();
                setConfirmClear(false);
                toast.success("Cleared all data");
              }}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-[10px] bg-danger px-4 py-2 text-xs font-bold text-on-brand"
            >
              Confirm erase everything
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-[10px] border border-danger-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
