"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, PenLine, ShieldCheck, Sparkles } from "lucide-react";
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
  const fileRef = useRef<HTMLInputElement | null>(null);

  const charCount = brief.trim().length;
  const isSampleMatch =
    brief.trim() === buildSampleBriefText(getTodayMY()).trim();

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const lower = file.name.toLowerCase();
    setIsExtractingFile(true);
    try {
      if (lower.endsWith(".pdf")) {
        const res = await extractPdfTextClient(file);
        if (res.looksScanned) {
          toast.error(
            "This PDF looks scanned (no selectable text). Copy-paste the text or create a manual plan."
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
        // Graceful instant fallback if running the sample brief without an API key configured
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
    const today = getTodayMY();
    setBrief(buildSampleBriefText(today));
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

      {/* Input Card */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExtractingFile || isReading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-muted"
            >
              <FileUp className="h-3.5 w-3.5 text-teal" />
              {isExtractingFile ? "Extracting..." : "Upload PDF / DOCX"}
            </button>

            <button
              type="button"
              disabled={isReading}
              onClick={handleInstantSample}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-[10px] bg-teal-soft px-3 py-1.5 text-xs font-bold text-teal-dark"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Sample FYP brief
            </button>
          </div>

          <span
            className={`font-mono text-[11px] font-semibold ${
              charCount > 12_000
                ? "text-danger"
                : charCount >= 200
                  ? "text-teal"
                  : "text-ink-subtle"
            }`}
          >
            {charCount.toLocaleString()} / 12,000 chars
          </span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          onChange={handleFileSelect}
          className="hidden"
        />

        <textarea
          rows={10}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder="Paste your assignment brief, deliverables, due date, and marking rubric here (200–12,000 characters)..."
          className="w-full rounded-xl border border-line bg-canvas p-3.5 text-xs leading-relaxed text-ink placeholder:text-ink-subtle focus:border-teal focus:outline-none"
        />

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            disabled={isReading || charCount < 200}
            onClick={handleReadBrief}
            className="inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center rounded-xl bg-teal px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isReading
              ? "Reading brief & verifying rubric..."
              : "Extract steps & review"}
          </button>

          <button
            type="button"
            disabled={isReading}
            onClick={handleManualFallback}
            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface px-4 py-3 text-xs font-semibold text-ink hover:bg-muted"
          >
            <PenLine className="h-3.5 w-3.5 text-ink-secondary" />
            Manual plan
          </button>
        </div>
      </section>
    </div>
  );
}
