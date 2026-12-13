"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  FileUp,
  Lock,
  PenLine,
  Share2,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildBlankManualDraft,
  buildOfflineSampleDraft,
  buildSampleBriefText,
} from "@/lib/ai/toPlanData";
import { AiCallError, describeAiError } from "@/lib/ai/chatJson";
import { BRIEF_MAX_CHARS, BRIEF_MIN_CHARS } from "@/lib/ai/briefPipeline";
import { providerName } from "@/lib/ai/providers";
import { readBriefWithAi } from "@/lib/ai/runAi";
import { useUserAiConfig } from "@/lib/hooks/use-user-ai";
import { AiModelChip, OwnModelErrorBanner } from "@/components/ai/ai-model-ui";
import { getTodayMY } from "@/lib/dates";
import {
  extractDocxTextClient,
  extractPdfTextClient,
} from "@/lib/docs/extract";
import { saveReviewDraftSession } from "@/lib/storage/draft";
import { BriefReadingProgress } from "@/components/ux/brief-reading-progress";
import { useOnline } from "@/lib/hooks/use-online";
import { consumeSharedBrief } from "@/lib/pwa/shared-brief";

const MIME_EXTENSIONS: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
  "text/plain": ".txt",
};

/** Lowercased file name, adding an extension from the MIME type when the name has none. */
function withMimeExtension(file: File): string {
  const lower = file.name.toLowerCase();
  if (/\.(pdf|docx|txt|md)$/.test(lower)) return lower;
  return lower + (MIME_EXTENSIONS[file.type] ?? "");
}

export default function StartBriefPage() {
  const router = useRouter();
  const [brief, setBrief] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [ownModelError, setOwnModelError] = useState<string | null>(null);
  const aiConfig = useUserAiConfig();
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [scannedWarning, setScannedWarning] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const online = useOnline();
  const [sourceLabel, setSourceLabel] = useState("Pasted brief");
  const [sharedName, setSharedName] = useState<string | null>(null);
  const [queuedOffline, setQueuedOffline] = useState(false);

  const charCount = brief.trim().length;
  const isSampleMatch =
    brief.trim() === buildSampleBriefText(getTodayMY()).trim();

  // Smart Brief Length Meter math (UX Feedback #12)
  const meterRatio = Math.min(1, charCount / 12_000);
  const meterStatus =
    charCount > 12_000
      ? {
          label: "Exceeds 12,000 limit",
          barColor: "var(--danger)",
          textColor: "text-danger",
        }
      : charCount >= 200
        ? {
            label: "Ready to read ✓",
            barColor: "var(--brand-teal)",
            textColor: "text-teal-dark",
          }
        : {
            label: `${200 - charCount} more chars needed`,
            barColor: "var(--border-strong)",
            textColor: "text-ink-subtle",
          };

  async function processUploadedFile(file: File) {
    const lower = withMimeExtension(file);
    setScannedWarning(null);
    setSourceLabel(file.name);
    setIsExtractingFile(true);
    try {
      if (lower.endsWith(".pdf")) {
        const res = await extractPdfTextClient(file);
        if (res.looksScanned) {
          setScannedWarning(
            "This PDF looks scanned (no selectable text). Copy-paste the text or build a manual plan in seconds.",
          );
          return;
        }
        setBrief(res.text.slice(0, 12_000));
        toast.success(`Extracted ${res.pageCount} PDF page(s) in your browser`);
      } else if (lower.endsWith(".docx")) {
        const res = await extractDocxTextClient(file);
        setBrief(res.text.slice(0, 12_000));
        toast.success("Extracted .docx brief in your browser");
      } else if (lower.endsWith(".txt") || lower.endsWith(".md")) {
        const txt = await file.text();
        setBrief(txt.slice(0, 12_000));
        toast.success("Loaded text file");
      } else {
        toast.error("Supported brief files: .pdf, .docx, .txt");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not extract document text",
      );
    } finally {
      setIsExtractingFile(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await processUploadedFile(file);
  }

  async function handleDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processUploadedFile(file);
  }

  async function handleReadBrief(useLapang = false) {
    const trimmed = brief.trim();
    if (!navigator.onLine) {
      setQueuedOffline(true);
      toast.info("Saved here — we'll read it as soon as you're back online.");
      return;
    }
    if (trimmed.length < BRIEF_MIN_CHARS) {
      toast.error("Paste at least 200 characters (or load the sample brief).");
      return;
    }
    if (trimmed.length > BRIEF_MAX_CHARS) {
      toast.error("Brief exceeds 12,000 characters. Trim extra appendices.");
      return;
    }

    setOwnModelError(null);
    setIsReading(true);
    const today = getTodayMY();
    try {
      const { draft } = await readBriefWithAi({
        brief: trimmed,
        today,
        config: aiConfig,
        useLapang,
      });
      saveReviewDraftSession(draft);
      router.push("/review");
    } catch (err) {
      if (err instanceof AiCallError) {
        // The user's own model failed: let them choose, never retry elsewhere silently.
        setOwnModelError(
          describeAiError(
            err,
            providerName(aiConfig.provider),
            aiConfig.provider,
          ),
        );
        return;
      }
      if (isSampleMatch) {
        saveReviewDraftSession(buildOfflineSampleDraft(today));
        toast.info("Using built-in sample brief breakdown (no API key set)");
        router.push("/review");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not read brief");
    } finally {
      setIsReading(false);
    }
  }

  // Offline queue: read automatically once connectivity returns (while this page is open)
  const readBriefRef = useRef(handleReadBrief);
  useEffect(() => {
    readBriefRef.current = handleReadBrief;
  });
  useEffect(() => {
    if (!queuedOffline) return;
    const onOnline = () => {
      setQueuedOffline(false);
      void readBriefRef.current();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queuedOffline]);

  // PWA share target: the service worker hands over the shared file via Cache Storage
  const processFileRef = useRef(processUploadedFile);
  useEffect(() => {
    processFileRef.current = processUploadedFile;
  });
  const receiveShared = useCallback(async (status: string) => {
    window.history.replaceState(null, "", "/start");
    if (status !== "1") {
      toast.info(
        "Couldn't receive the shared file — tap Upload to pick it instead.",
      );
      return;
    }
    try {
      const shared = await consumeSharedBrief();
      if (shared?.file) {
        setSharedName(shared.file.name);
        await processFileRef.current(shared.file);
      } else if (shared?.text) {
        setSharedName("Shared text");
        setSourceLabel("Shared text");
        setBrief(shared.text.slice(0, 12_000));
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not open shared file",
      );
    }
  }, []);

  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("shared");
    if (status) Promise.resolve().then(() => receiveShared(status));
  }, [receiveShared]);

  function handleManualFallback() {
    const draft = buildBlankManualDraft(getTodayMY());
    saveReviewDraftSession(draft);
    router.push("/review");
  }

  function handleInstantSample() {
    setScannedWarning(null);
    setBrief(buildSampleBriefText(getTodayMY()));
    setSourceLabel("Sample FYP brief");
    toast.success("Loaded sample CSC302 FYP brief");
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
            ADD ASSIGNMENT BRIEF
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Break down a brief
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            AI extracts deliverables, verified rubric quotes, and step
            hours—never writes your assignment.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-dark" />
          Brief not stored
        </span>
      </div>

      {sharedName && (
        <section className="flex items-center gap-3 rounded-[14px] border-[1.5px] border-teal bg-surface p-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-teal-soft text-teal-dark">
            <Share2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">{sharedName}</p>
            <p className="flex items-center gap-1 text-[11px] text-ink-subtle">
              <Lock className="h-3 w-3" />
              Shared into Lapang · text extracted on this device, never uploaded
            </p>
          </div>
        </section>
      )}

      {queuedOffline && (
        <section className="flex items-start gap-2.5 rounded-xl border border-urgent-border bg-urgent-bg px-3.5 py-2.5 text-xs text-urgent-ink">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Waiting for a connection. Keep this page open and we&apos;ll read
            your brief automatically.
          </span>
        </section>
      )}

      {/* Actionable Error Recovery Card for Scanned PDFs (UX Feedback #8) */}
      {scannedWarning && (
        <section className="rounded-2xl border border-urgent-border bg-urgent-bg p-4 space-y-2.5">
          <div className="flex items-start gap-2 text-xs font-bold text-urgent-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-urgent" />
            <span>{scannedWarning}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleManualFallback}
              className="pressable cursor-pointer rounded-lg border border-urgent-border bg-surface px-3 py-1.5 text-xs font-bold text-urgent"
            >
              Create manual plan
            </button>
            <button
              type="button"
              onClick={() => setScannedWarning(null)}
              className="pressable cursor-pointer rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary"
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {/* Input Card with Active Drag-Over Dropzone (UX Feedback #7) */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-colors duration-150 ${
          isDragOver
            ? "border-[1.5px] border-teal bg-teal-soft"
            : "border-line bg-surface"
        }`}
      >
        {isDragOver ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <FileUp className="h-7 w-7 text-teal-dark" />
            <p className="mt-2 text-sm font-bold text-teal-dark">
              Drop PDF, DOCX, or TXT brief to extract
            </p>
            <p className="mt-0.5 text-xs text-teal-dark">
              Parsed 100% in your browser · Never stored on server
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExtractingFile || isReading}
                  onClick={() => fileRef.current?.click()}
                  className="pressable inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-muted"
                >
                  <FileUp className="h-3.5 w-3.5 text-teal-dark" />
                  {isExtractingFile ? "Extracting..." : "Upload PDF / DOCX"}
                </button>

                <button
                  type="button"
                  disabled={isReading}
                  onClick={handleInstantSample}
                  className="pressable inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-teal-soft px-3 py-1.5 text-xs font-bold text-teal-dark"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Sample FYP brief
                </button>
              </div>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt,.md"
              onChange={handleFileSelect}
              className="hidden"
            />

            <textarea
              rows={9}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Paste your assignment brief, deliverables, due date, and marking rubric here — or drag & drop a PDF/DOCX..."
              className="w-full rounded-xl border border-line bg-canvas p-3.5 text-xs leading-relaxed text-ink placeholder:text-ink-subtle focus:border-teal focus:outline-none"
            />

            {/* Smart Brief Length Meter (UX Feedback #12) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className={`font-semibold ${meterStatus.textColor}`}>
                  {meterStatus.label}
                </span>
                <span className="font-mono font-semibold text-ink-subtle">
                  {charCount.toLocaleString()} / 12,000 chars
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  style={{
                    transform: `scaleX(${Math.max(charCount > 0 ? 0.04 : 0, meterRatio)})`,
                    backgroundColor: meterStatus.barColor,
                    transitionTimingFunction: "var(--ease-enter)",
                  }}
                  className="h-full w-full origin-left transition-transform duration-200"
                />
              </div>
            </div>

            {/* Live AI Reading Progress + review skeleton */}
            {isReading && <BriefReadingProgress sourceLabel={sourceLabel} />}

            {ownModelError && !isReading && (
              <OwnModelErrorBanner
                message={ownModelError}
                busy={isReading}
                onUseLapang={() => void handleReadBrief(true)}
              />
            )}

            <AiModelChip />

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={
                  isReading ||
                  queuedOffline ||
                  charCount < BRIEF_MIN_CHARS ||
                  charCount > BRIEF_MAX_CHARS
                }
                onClick={() => void handleReadBrief()}
                className="pressable inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center rounded-xl bg-teal px-5 py-3 text-sm font-bold text-on-brand hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isReading
                  ? "Reading brief..."
                  : queuedOffline
                    ? "Waiting for connection…"
                    : online
                      ? "Extract steps & review"
                      : "Read when back online"}
              </button>

              <button
                type="button"
                disabled={isReading}
                onClick={handleManualFallback}
                className="pressable inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-4 py-3 text-xs font-semibold text-ink hover:bg-muted"
              >
                <PenLine className="h-3.5 w-3.5 text-ink-secondary" />
                Manual plan
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
