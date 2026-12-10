"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  FileUp,
  PenLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildBlankManualDraft,
  buildOfflineSampleDraft,
  buildSampleBriefText,
  PlanReviewDraft,
} from "@/lib/ai/toPlanData";
import { getTodayMY } from "@/lib/dates";
import { extractDocxTextClient, extractPdfTextClient } from "@/lib/docs/extract";
import { saveReviewDraftSession } from "@/lib/storage/draft";

export default function StartBriefPage() {
  const router = useRouter();
  const [brief, setBrief] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [scannedWarning, setScannedWarning] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const charCount = brief.trim().length;
  const isSampleMatch =
    brief.trim() === buildSampleBriefText(getTodayMY()).trim();

  // Smart Brief Length Meter math (UX Feedback #12)
  const meterRatio = Math.min(1, charCount / 12_000);
  const meterStatus =
    charCount > 12_000
      ? { label: "Exceeds 12,000 limit", barColor: "#C62828", textColor: "text-danger" }
      : charCount >= 200
        ? { label: "Ready to read ✓", barColor: "#0D7482", textColor: "text-teal" }
        : {
            label: `${200 - charCount} more chars needed`,
            barColor: "#BFCFD5",
            textColor: "text-ink-subtle",
          };

  async function processUploadedFile(file: File) {
    const lower = file.name.toLowerCase();
    setScannedWarning(null);
    setIsExtractingFile(true);
    try {
      if (lower.endsWith(".pdf")) {
        const res = await extractPdfTextClient(file);
        if (res.looksScanned) {
          setScannedWarning(
            "This PDF looks scanned (no selectable text). Copy-paste the text or build a manual plan in seconds."
          );
          return;
        }
        setBrief(res.text.slice(0, 12_000));
        toast.success(
          `Extracted ${res.pageCount} PDF page(s) in your browser`
        );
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
        err instanceof Error ? err.message : "Could not extract document text"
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

  async function handleReadBrief() {
    const trimmed = brief.trim();
    if (trimmed.length < 200) {
      toast.error("Paste at least 200 characters (or load the sample brief).");
      return;
    }
    if (trimmed.length > 12_000) {
      toast.error("Brief exceeds 12,000 characters. Trim extra appendices.");
      return;
    }

    setIsReading(true);
    try {
      const today = getTodayMY();
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief: trimmed, today }),
      });

      const payload = await res.json();
      if (!res.ok) {
        if (isSampleMatch) {
          const sampleDraft = buildOfflineSampleDraft(today);
          saveReviewDraftSession(sampleDraft);
          toast.info("Using built-in sample brief breakdown (no API key set)");
          router.push("/review");
          return;
        }
        throw new Error(payload.error ?? "AI brief reader failed.");
      }

      saveReviewDraftSession(payload.draft as PlanReviewDraft);
      router.push("/review");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read brief");
    } finally {
      setIsReading(false);
    }
  }

  function handleManualFallback() {
    const draft = buildBlankManualDraft(getTodayMY());
    saveReviewDraftSession(draft);
    router.push("/review");
  }

  function handleInstantSample() {
    setScannedWarning(null);
    setBrief(buildSampleBriefText(getTodayMY()));
    toast.success("Loaded sample CSC302 FYP brief");
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal uppercase">
            ADD ASSIGNMENT BRIEF
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Break down a brief
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            AI extracts deliverables, verified rubric quotes, and step hours—never
            writes your assignment.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
          <ShieldCheck className="h-3.5 w-3.5 text-teal" />
          Brief not stored
        </span>
      </div>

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
            <FileUp className="h-7 w-7 text-teal" />
            <p className="mt-2 text-sm font-bold text-teal-dark">
              Drop PDF, DOCX, or TXT brief to extract
            </p>
            <p className="mt-0.5 text-xs text-teal">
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
                  <FileUp className="h-3.5 w-3.5 text-teal" />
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

            {/* Live AI Reading Stepper (UX Feedback #3) */}
            {isReading && (
              <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2.5">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-ink">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-teal-soft text-teal">
                    <Check className="h-3 w-3 stroke-[2.5]" />
                  </span>
                  Brief validated locally ({charCount.toLocaleString()} chars)
                </div>
                <div className="flex items-center gap-2.5 text-xs font-bold text-teal">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-teal bg-surface">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-teal" />
                  </span>
                  Reading deliverables, due dates &amp; rubric...
                </div>
                <div className="flex items-center gap-2.5 text-xs font-medium text-ink-subtle">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted font-mono text-[10px] font-bold">
                    3
                  </span>
                  Verify verbatim quotes &amp; preview free-gap fit
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={isReading || charCount < 200 || charCount > 12_000}
                onClick={handleReadBrief}
                className="pressable inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center rounded-xl bg-teal px-5 py-3 text-sm font-bold text-white hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isReading
                  ? "Reading brief..."
                  : "Extract steps & review"}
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
