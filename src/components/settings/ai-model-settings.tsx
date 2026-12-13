"use client";

import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, Lock, XCircle } from "lucide-react";
import { toast } from "sonner";
import { describeAiError } from "@/lib/ai/chatJson";
import {
  isAllowedBaseUrl,
  PROVIDER_IDS,
  PROVIDERS,
  providerBaseUrl,
  ProviderId,
  providerName,
} from "@/lib/ai/providers";
import { listProviderModels, testUserModel } from "@/lib/ai/runAi";
import {
  clearUserAiConfig,
  DEFAULT_USER_AI_CONFIG,
  isOwnModelReady,
  saveUserAiConfig,
  UserAiConfig,
} from "@/lib/ai/userModel";
import { useHydrated, useUserAiConfig } from "@/lib/hooks/use-user-ai";

type Status =
  | { state: "idle" }
  | { state: "testing" }
  | { state: "ok"; imageSupport: UserAiConfig["imageSupport"] }
  | { state: "error"; message: string };

const LABEL =
  "font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase";
const INPUT =
  "min-h-[44px] w-full rounded-[10px] border border-line-strong bg-canvas px-3 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-teal focus:outline-none";

function Radio({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`h-[22px] w-[22px] shrink-0 rounded-full bg-surface ${
        on ? "border-[7px] border-teal" : "border-2 border-line-strong"
      }`}
    />
  );
}

function SourceChoice({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const options = [
    {
      value: false,
      title: "Lapang free AI",
      hint: "Free · up to 25 reads a day · shared model",
    },
    {
      value: true,
      title: "My own model",
      hint: "Your provider, your key, your limits",
    },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Who reads your briefs"
      className="overflow-hidden rounded-[14px] border border-line bg-surface"
    >
      {options.map((o) => (
        <button
          key={o.title}
          type="button"
          role="radio"
          aria-checked={enabled === o.value}
          onClick={() => onChange(o.value)}
          className={`flex min-h-[60px] w-full cursor-pointer items-center justify-between gap-3 border-t border-line px-3.5 py-2.5 text-left first:border-t-0 ${
            enabled === o.value ? "bg-teal-soft" : "hover:bg-muted"
          }`}
        >
          <span>
            <span className="block text-sm font-semibold text-ink">
              {o.title}
            </span>
            <span className="block text-xs text-ink-subtle">{o.hint}</span>
          </span>
          <Radio on={enabled === o.value} />
        </button>
      ))}
    </div>
  );
}

function StatusLine({ status, model }: { status: Status; model: string }) {
  if (status.state === "idle") return null;
  if (status.state === "testing")
    return <p className="text-xs text-ink-subtle">Testing connection…</p>;
  if (status.state === "error")
    return (
      <p
        role="alert"
        className="flex items-start gap-1.5 text-xs text-danger-ink"
      >
        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {status.message}
      </p>
    );
  const images =
    status.imageSupport === "yes"
      ? "can read timetable screenshots"
      : status.imageSupport === "no"
        ? "can't read images, so screenshots use Lapang AI"
        : "image support unknown";
  return (
    <p
      role="status"
      className="flex items-start gap-1.5 text-xs text-ink-secondary"
    >
      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-dark" />
      Connected · {model} {images}
    </p>
  );
}

function AiModelForm({ initial }: { initial: UserAiConfig }) {
  const [cfg, setCfg] = useState(initial);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const preset = PROVIDERS[cfg.provider];
  const editableUrl = cfg.provider === "ollama" || cfg.provider === "custom";
  const urlOk = isAllowedBaseUrl(providerBaseUrl(cfg));

  function update(patch: Partial<UserAiConfig>) {
    const connectionChanged = ["provider", "baseUrl", "model", "apiKey"].some(
      (k) => k in patch,
    );
    const next: UserAiConfig = {
      ...cfg,
      ...patch,
      ...(connectionChanged ? { imageSupport: "unknown" as const } : {}),
    };
    setCfg(next);
    if (connectionChanged) setStatus({ state: "idle" });
    try {
      saveUserAiConfig(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  function pickProvider(provider: ProviderId) {
    setModels([]);
    update({ provider, model: "", baseUrl: "" });
  }

  async function loadModels() {
    setLoadingModels(true);
    try {
      const ids = await listProviderModels(cfg);
      setModels(ids);
      toast.success(
        `Loaded ${ids.length} models from ${providerName(cfg.provider)}`,
      );
    } catch (err) {
      toast.error(
        describeAiError(err, providerName(cfg.provider), cfg.provider),
      );
    } finally {
      setLoadingModels(false);
    }
  }

  async function runTest() {
    setStatus({ state: "testing" });
    const res = await testUserModel(cfg);
    if (!res.ok) {
      setStatus({ state: "error", message: res.message });
      return;
    }
    setStatus({ state: "ok", imageSupport: res.imageSupport });
    update({ imageSupport: res.imageSupport });
  }

  function removeKey() {
    clearUserAiConfig();
    setCfg(DEFAULT_USER_AI_CONFIG);
    setModels([]);
    setStatus({ state: "idle" });
    toast.success("Key removed. Lapang AI will read your briefs.");
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2.5">
        <h2 className={LABEL}>Who reads your briefs</h2>
        <SourceChoice
          enabled={cfg.enabled}
          onChange={(enabled) => update({ enabled })}
        />
      </section>

      {cfg.enabled && (
        <>
          <section className="space-y-2.5">
            <h2 className={LABEL}>Provider</h2>
            <div
              role="radiogroup"
              aria-label="Provider"
              className="grid grid-cols-3 gap-2"
            >
              {PROVIDER_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={cfg.provider === id}
                  onClick={() => pickProvider(id)}
                  className={`min-h-[44px] cursor-pointer rounded-[10px] border font-mono text-xs font-bold ${
                    cfg.provider === id
                      ? "border-teal bg-teal text-on-brand"
                      : "border-line-strong bg-surface text-ink hover:bg-muted"
                  }`}
                >
                  {PROVIDERS[id].label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <h2 className={LABEL}>Connection</h2>
            <div className="divide-y divide-line rounded-[14px] border border-line bg-surface">
              {editableUrl && (
                <label className="block space-y-1.5 px-3.5 py-3">
                  <span className="block text-sm font-semibold text-ink">
                    Address
                  </span>
                  <input
                    className={INPUT}
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={preset.baseUrl ?? "https://your-server/v1"}
                    maxLength={300}
                    value={cfg.baseUrl}
                    onChange={(e) => update({ baseUrl: e.target.value })}
                  />
                  <span
                    className={`block text-xs ${urlOk ? "text-ink-subtle" : "text-danger-ink"}`}
                  >
                    {urlOk
                      ? "OpenAI-compatible address ending in /v1"
                      : "Use https://, or http:// only for localhost"}
                  </span>
                </label>
              )}

              {cfg.provider !== "ollama" && (
                <div className="space-y-1.5 px-3.5 py-3">
                  <label
                    htmlFor="ai-key"
                    className="block text-sm font-semibold text-ink"
                  >
                    API key{preset.needsKey ? "" : " (optional)"}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="ai-key"
                      className={INPUT}
                      type={showKey ? "text" : "password"}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={500}
                      value={cfg.apiKey}
                      onChange={(e) => update({ apiKey: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? "Hide key" : "Show key"}
                      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-teal-dark hover:bg-muted"
                    >
                      {showKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <span className="block text-xs text-ink-subtle">
                    {preset.keyUrl ? (
                      <a
                        href={preset.keyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {preset.keyHint}
                      </a>
                    ) : (
                      preset.keyHint
                    )}
                  </span>
                </div>
              )}

              <div className="space-y-1.5 px-3.5 py-3">
                <label
                  htmlFor="ai-model"
                  className="block text-sm font-semibold text-ink"
                >
                  Model
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ai-model"
                    className={INPUT}
                    list="ai-model-list"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={120}
                    placeholder={preset.modelPlaceholder}
                    value={cfg.model}
                    onChange={(e) => update({ model: e.target.value })}
                  />
                  <datalist id="ai-model-list">
                    {models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <button
                    type="button"
                    onClick={loadModels}
                    disabled={
                      loadingModels ||
                      (preset.needsKey && !cfg.apiKey.trim()) ||
                      !urlOk
                    }
                    className="min-h-[44px] shrink-0 cursor-pointer rounded-[10px] px-2 text-sm font-semibold text-teal-dark hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loadingModels ? "Loading…" : "Load list"}
                  </button>
                </div>
                <span className="block text-xs text-ink-subtle">
                  {models.length > 0
                    ? `${models.length} models available, start typing to filter`
                    : "Type a model name, or load the list from your provider"}
                </span>
              </div>

              {cfg.provider === "ollama" && (
                <p className="px-3.5 py-3 text-xs text-ink-secondary">
                  Start Ollama with{" "}
                  <code className="font-mono">
                    OLLAMA_ORIGINS={window.location.origin}
                  </code>{" "}
                  so this page is allowed to talk to it. Your browser may ask
                  for permission to reach this computer.
                </p>
              )}

              <div className="flex min-h-[60px] items-center justify-between gap-3 px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    Remember key on this device
                  </p>
                  <p className="text-xs text-ink-subtle">
                    Off: forgotten when you close this tab
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg.remember}
                  aria-label="Remember key on this device"
                  onClick={() => update({ remember: !cfg.remember })}
                  className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                    cfg.remember ? "bg-teal" : "bg-line-strong"
                  }`}
                >
                  <span
                    className={`block h-4.5 w-4.5 rounded-full bg-surface transition-transform ${
                      cfg.remember ? "translate-x-5.5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          <button
            type="button"
            onClick={runTest}
            disabled={!isOwnModelReady(cfg) || status.state === "testing"}
            className="pressable min-h-[48px] w-full cursor-pointer rounded-xl border border-line-strong bg-surface text-sm font-bold text-teal-dark hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {status.state === "testing" ? "Testing…" : "Test connection"}
          </button>
          {!isOwnModelReady(cfg) && (
            <p className="text-xs text-ink-subtle">
              Add {preset.needsKey && !cfg.apiKey.trim() ? "a key and " : ""}a
              model to start using it. Until then, Lapang AI reads your briefs.
            </p>
          )}
          <StatusLine status={status} model={cfg.model} />

          <p className="flex gap-2.5 rounded-[14px] border border-teal-tint bg-teal-soft px-3.5 py-3 text-xs text-ink-secondary">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-dark" />
            Your key and briefs go straight from this device to{" "}
            {providerName(cfg.provider)}. Lapang&apos;s server never sees them,
            and your key is never synced to your account.
          </p>

          <button
            type="button"
            onClick={removeKey}
            className="pressable min-h-[48px] w-full cursor-pointer rounded-xl border border-danger-border bg-surface text-sm font-bold text-danger-ink hover:bg-danger-bg"
          >
            Remove key · use Lapang AI
          </button>
        </>
      )}
    </div>
  );
}

/** Settings → AI model. Renders after hydration so the form starts from saved values. */
export function AiModelSettings() {
  const hydrated = useHydrated();
  const config = useUserAiConfig();
  if (!hydrated) return null;
  return <AiModelForm initial={config} />;
}
