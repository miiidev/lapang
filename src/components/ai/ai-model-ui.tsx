"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, Sparkles } from "lucide-react";
import { PROVIDERS, providerName } from "@/lib/ai/providers";
import { isOwnModelReady } from "@/lib/ai/userModel";
import { useHydrated, useUserAiConfig } from "@/lib/hooks/use-user-ai";

/** "Which model will read this" chip, shown next to AI actions. */
export function AiModelChip() {
  const hydrated = useHydrated();
  const cfg = useUserAiConfig();
  const own = hydrated && isOwnModelReady(cfg);
  const label = own
    ? cfg.provider === "custom"
      ? `${cfg.model} · your AI server`
      : `${cfg.model} · your ${PROVIDERS[cfg.provider].label} ${cfg.apiKey.trim() ? "key" : "model"}`
    : "Lapang free AI";
  return (
    <div className="flex items-center gap-2">
      <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-line bg-muted px-2.5 py-1 font-mono text-[11px] text-ink-secondary">
        <Sparkles className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </span>
      <Link
        href="/settings/ai"
        className="inline-flex min-h-[44px] shrink-0 items-center text-xs font-semibold text-teal-dark hover:underline"
      >
        Change
      </Link>
    </div>
  );
}

/** Shown when the user's own model fails: they choose what happens next. */
export function OwnModelErrorBanner({
  message,
  onUseLapang,
  busy,
}: {
  message: string;
  onUseLapang: () => void;
  busy?: boolean;
}) {
  return (
    <section
      role="alert"
      className="space-y-2.5 rounded-[14px] border border-danger-border bg-danger-bg p-3.5"
    >
      <p className="flex items-start gap-2 text-sm font-semibold text-danger-ink">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {message}
      </p>
      <p className="text-xs text-ink">
        Nothing was sent anywhere else. Fix your model, or read this one with
        Lapang&apos;s free AI.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onUseLapang}
          disabled={busy}
          className="pressable min-h-[44px] cursor-pointer rounded-xl border border-line-strong bg-surface text-sm font-bold text-teal-dark hover:bg-muted disabled:opacity-50"
        >
          Use Lapang AI
        </button>
        <Link
          href="/settings/ai"
          className="pressable inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-surface text-sm font-bold text-teal-dark hover:bg-muted"
        >
          Fix model
        </Link>
      </div>
    </section>
  );
}

/** Settings home: row linking to the AI model page. */
export function AiModelSettingsLink() {
  const hydrated = useHydrated();
  const cfg = useUserAiConfig();
  const own = hydrated && isOwnModelReady(cfg);
  return (
    <Link
      href="/settings/ai"
      className="flex min-h-[60px] items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 hover:bg-muted"
    >
      <span className="flex items-center gap-2.5">
        <Sparkles className="h-4 w-4 text-teal-dark" />
        <span>
          <span className="block text-sm font-bold text-ink">AI model</span>
          <span className="block text-xs text-ink-secondary">
            {own
              ? `${cfg.model} via ${providerName(cfg.provider)}`
              : "Lapang free AI · or bring your own model"}
          </span>
        </span>
      </span>
      <ChevronRight className="h-4 w-4 text-ink-subtle" />
    </Link>
  );
}
