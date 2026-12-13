"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  GitMerge,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useLapang } from "@/components/providers/lapang-provider";
import { AiCallError, describeAiError } from "@/lib/ai/chatJson";
import { BRIEF_MIN_CHARS } from "@/lib/ai/briefPipeline";
import { providerName } from "@/lib/ai/providers";
import { readBriefWithAi } from "@/lib/ai/runAi";
import { useUserAiConfig } from "@/lib/hooks/use-user-ai";
import {
  buildBlankManualDraft,
  mergeSecondBriefIntoDraft,
  PlanReviewDraft,
} from "@/lib/ai/toPlanData";
import {
  COURSE_COLOR_KEYS,
  COURSE_COLORS,
  CourseColorKey,
  extractCourseCode,
} from "@/lib/courseColors";
import {
  formatDisplayDate,
  formatDisplayTime,
  getNowTimeMY,
  getTodayMY,
} from "@/lib/dates";
import { previewPlanFit } from "@/lib/schedule/multiPlan";
import { DEFAULT_TIMETABLE_DATA, PlanStep } from "@/lib/schedule/types";
import {
  clearReviewDraftSession,
  loadReviewDraftSession,
  saveReviewDraftSession,
} from "@/lib/storage/draft";

export default function ReviewBriefPage() {
  const router = useRouter();
  const { timetableEnv, plans, createPlan, updatePlan, isReady } = useLapang();

  const [draft, setDraft] = useState<PlanReviewDraft | null>(null);
  const [showRubric, setShowRubric] = useState(false);
  const [showMergeBox, setShowMergeBox] = useState(false);
  const [secondBrief, setSecondBrief] = useState("");
  const [isMerging, setIsMerging] = useState(false);
  const aiConfig = useUserAiConfig();
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const loaded = loadReviewDraftSession();
    Promise.resolve().then(() => {
      const baseDraft = loaded ?? buildBlankManualDraft(getTodayMY());
      // Gap #5: Auto-inherit custom subject color from Timetable classes when creating a new plan
      if (!baseDraft.planId && timetableEnv?.data.classes.length) {
        const targetCodes = [
          extractCourseCode(baseDraft.title),
          baseDraft.data.shortLabel
            ? extractCourseCode(baseDraft.data.shortLabel)
            : "",
        ].filter(Boolean);
        const matchedClass = timetableEnv.data.classes.find(
          (c) => c.color && targetCodes.includes(extractCourseCode(c.name)),
        );
        if (
          matchedClass?.color &&
          matchedClass.color !== baseDraft.data.color
        ) {
          setDraft({
            ...baseDraft,
            data: { ...baseDraft.data, color: matchedClass.color },
          });
          return;
        }
      }
      setDraft(baseDraft);
    });
  }, [timetableEnv]);

  function updateDraft(next: PlanReviewDraft) {
    setDraft(next);
    saveReviewDraftSession(next);
  }

  const tt = timetableEnv?.data ?? DEFAULT_TIMETABLE_DATA;
  const today = getTodayMY();
  const now = getNowTimeMY();

  const fit = useMemo(() => {
    if (!draft) return null;
    return previewPlanFit({
      draftPlanData: draft.data,
      existingPlans: plans,
      excludePlanId: draft.planId,
      timetable: tt,
      today,
      now,
    });
  }, [draft, plans, tt, today, now]);

  if (!draft || !isReady) {
    return <div className="h-72 rounded-2xl border border-line bg-surface" />;
  }

  const primaryDel = draft.data.deliverables[0];
  const totalEstHours =
    Math.round(
      draft.data.steps.reduce((acc, s) => acc + s.est_hours, 0) * 100,
    ) / 100;
  const verifiedQuotesCount = draft.data.rubric.filter(
    (r) => !r.quote_unverified,
  ).length;

  function handleStepPatch(stepId: string, patch: Partial<PlanStep>) {
    if (!draft) return;
    updateDraft({
      ...draft,
      data: {
        ...draft.data,
        steps: draft.data.steps.map((s) =>
          s.id === stepId ? { ...s, ...patch } : s,
        ),
      },
    });
  }

  function handleMoveStep(idx: number, dir: -1 | 1) {
    if (!draft) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= draft.data.steps.length) return;
    const copy = [...draft.data.steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, item);
    updateDraft({
      ...draft,
      data: {
        ...draft.data,
        steps: copy.map((s, i) => ({ ...s, order: i })),
      },
    });
  }

  function handleAddStep() {
    if (!draft) return;
    const nextIdx = draft.data.steps.length;
    const newStep: PlanStep = {
      id: `step_${Date.now().toString(36)}`,
      order: nextIdx,
      title: "New assignment step",
      est_hours: 1,
      linked_criterion: null,
      deliverable_id: primaryDel?.id ?? null,
      uncertain: false,
      done: false,
      sessions: [],
      unscheduled_hours: 0,
    };
    updateDraft({
      ...draft,
      data: {
        ...draft.data,
        steps: [...draft.data.steps, newStep],
      },
    });
  }

  function handleRemoveStep(stepId: string) {
    if (!draft) return;
    if (draft.data.steps.length <= 1) {
      toast.error("Keep at least 1 step in the plan.");
      return;
    }
    updateDraft({
      ...draft,
      data: {
        ...draft.data,
        steps: draft.data.steps
          .filter((s) => s.id !== stepId)
          .map((s, i) => ({ ...s, order: i })),
      },
    });
  }

  async function handleMergeSecondBrief(useLapang = false) {
    if (!draft) return;
    const trimmed = secondBrief.trim();
    if (trimmed.length < BRIEF_MIN_CHARS) {
      toast.error("Paste at least 200 characters for the second brief.");
      return;
    }
    setIsMerging(true);
    try {
      const { draft: second } = await readBriefWithAi({
        brief: trimmed,
        today,
        config: aiConfig,
        useLapang,
      });
      updateDraft(mergeSecondBriefIntoDraft(draft, second));
      setSecondBrief("");
      setShowMergeBox(false);
      toast.success("Merged second brief into plan");
    } catch (err) {
      if (err instanceof AiCallError) {
        toast.error(
          describeAiError(
            err,
            providerName(aiConfig.provider),
            aiConfig.provider,
          ),
          {
            action: {
              label: "Use Lapang AI",
              onClick: () => void handleMergeSecondBrief(true),
            },
          },
        );
        return;
      }
      toast.error(err instanceof Error ? err.message : "Merge failed");
    } finally {
      setIsMerging(false);
    }
  }

  async function handleSlotIntoSchedule() {
    if (!draft || !fit) return;
    if (!primaryDel?.due_date || !primaryDel.date_confirmed) {
      toast.error(
        "Confirm the due date first so Lapang can schedule backward.",
      );
      return;
    }

    setIsSaving(true);
    try {
      if (draft.planId) {
        await updatePlan(draft.planId, {
          title: draft.title.trim() || "Untitled Plan",
          data: fit.scheduledPlanData,
        });
        toast.success("Updated plan & slotted sessions");
      } else {
        await createPlan({
          title: draft.title.trim() || "Untitled Plan",
          data: fit.scheduledPlanData,
        });
        toast.success(
          `Slotted ${fit.gapCount} study session(s) into your free gaps`,
        );
      }
      clearReviewDraftSession();
      router.push("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save plan");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/start"
          className="text-xs font-semibold text-ink-secondary hover:text-ink"
        >
          ← Back
        </Link>
        <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
          Brief not stored
        </span>
      </div>

      {/* Editable Plan Title & Course Metadata */}
      <section className="space-y-2.5">
        <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
          {draft.data.source === "ai" ? "AI BRIEF BREAKDOWN" : "MANUAL PLAN"}
        </p>
        <input
          type="text"
          value={draft.title}
          onChange={(e) => updateDraft({ ...draft, title: e.target.value })}
          className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-xl font-extrabold tracking-[-0.02em] text-ink focus:border-teal focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={16}
              placeholder="Short tag (e.g. CSC302)"
              value={draft.data.shortLabel ?? ""}
              onChange={(e) =>
                updateDraft({
                  ...draft,
                  data: {
                    ...draft.data,
                    shortLabel: e.target.value || undefined,
                  },
                })
              }
              className="min-h-[34px] w-36 rounded-lg border border-line bg-surface px-2.5 font-mono text-xs font-semibold text-ink"
            />

            <select
              value={draft.data.settings.bufferDays}
              onChange={(e) =>
                updateDraft({
                  ...draft,
                  data: {
                    ...draft.data,
                    settings: { bufferDays: Number(e.target.value) },
                  },
                })
              }
              className="min-h-[34px] rounded-lg border border-line bg-surface px-2 font-mono text-xs font-semibold text-ink"
            >
              {[0, 1, 2, 3].map((b) => (
                <option key={b} value={b}>
                  {b}d buffer
                </option>
              ))}
            </select>
          </div>

          {/* 8-Color Picker */}
          <div className="flex items-center gap-1.5">
            {COURSE_COLOR_KEYS.map((ck: CourseColorKey) => {
              const selected = (draft.data.color ?? "teal") === ck;
              return (
                <button
                  key={ck}
                  type="button"
                  aria-label={`Color ${ck}`}
                  onClick={() =>
                    updateDraft({
                      ...draft,
                      data: { ...draft.data, color: ck },
                    })
                  }
                  style={{ backgroundColor: COURSE_COLORS[ck].dot }}
                  className={`h-5 w-5 cursor-pointer rounded-full ${
                    selected ? "ring-2 ring-ink ring-offset-2" : "opacity-75"
                  }`}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* Due Date Confirmation Banner (Screen 04 style) */}
      {primaryDel && (
        <section
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            primaryDel.date_confirmed && primaryDel.due_date
              ? "border-line bg-surface"
              : "border-urgent-border bg-urgent-bg"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p
                className={`font-mono text-[11px] font-bold uppercase ${
                  primaryDel.date_confirmed && primaryDel.due_date
                    ? "text-teal-dark"
                    : "text-urgent"
                }`}
              >
                DUE{" "}
                {primaryDel.due_date
                  ? formatDisplayDate(primaryDel.due_date).toUpperCase()
                  : "DATE REQUIRED"}{" "}
                {primaryDel.due_time
                  ? `· ${formatDisplayTime(primaryDel.due_time)}`
                  : ""}
              </p>
              <p
                className={`text-xs font-medium ${
                  primaryDel.date_confirmed && primaryDel.due_date
                    ? "text-ink-secondary"
                    : "text-urgent-ink"
                }`}
              >
                {primaryDel.date_confirmed && primaryDel.due_date
                  ? `Confirmed (${draft.data.settings.bufferDays}d buffer before deadline)`
                  : "Confirm extracted due date before scheduling"}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!primaryDel.due_date) {
                  toast.error("Pick a due date below first.");
                  return;
                }
                updateDraft({
                  ...draft,
                  data: {
                    ...draft.data,
                    deliverables: draft.data.deliverables.map((d, i) =>
                      i === 0
                        ? {
                            ...d,
                            date_confirmed: !d.date_confirmed,
                            due_date_assumed: false,
                          }
                        : d,
                    ),
                  },
                });
              }}
              className={`min-h-[34px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold ${
                primaryDel.date_confirmed && primaryDel.due_date
                  ? "border-teal bg-teal-soft text-teal-dark"
                  : "border-urgent-border bg-surface text-urgent"
              }`}
            >
              {primaryDel.date_confirmed && primaryDel.due_date
                ? "Confirmed ✓"
                : "Confirm"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={primaryDel.due_date ?? ""}
              onChange={(e) =>
                updateDraft({
                  ...draft,
                  data: {
                    ...draft.data,
                    deliverables: draft.data.deliverables.map((d, i) =>
                      i === 0
                        ? {
                            ...d,
                            due_date: e.target.value || null,
                            date_confirmed: Boolean(e.target.value),
                          }
                        : d,
                    ),
                  },
                })
              }
              className="min-h-[36px] rounded-lg border border-line bg-surface px-2.5 font-mono text-xs text-ink"
            />
            <input
              type="time"
              value={primaryDel.due_time ?? "17:00"}
              onChange={(e) =>
                updateDraft({
                  ...draft,
                  data: {
                    ...draft.data,
                    deliverables: draft.data.deliverables.map((d, i) =>
                      i === 0 ? { ...d, due_time: e.target.value } : d,
                    ),
                  },
                })
              }
              className="min-h-[36px] rounded-lg border border-line bg-surface px-2.5 font-mono text-xs text-ink"
            />
          </div>
        </section>
      )}

      {/* Rubric Verification Strip */}
      {draft.data.rubric.length > 0 && (
        <section className="rounded-xl bg-teal-soft p-3">
          <button
            type="button"
            onClick={() => setShowRubric((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between text-left"
          >
            <span className="text-xs font-semibold text-teal-dark">
              {verifiedQuotesCount}/{draft.data.rubric.length} rubric quotes
              verified from brief
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-teal-dark">
              {totalEstHours}h total
              {showRubric ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {showRubric && (
            <ul className="mt-3 space-y-2 border-t border-line pt-2.5">
              {draft.data.rubric.map((r, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-line bg-surface p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      {r.criterion}
                      {r.weight_percent !== null
                        ? ` (${r.weight_percent}%)`
                        : ""}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold uppercase ${
                        r.quote_unverified ? "text-urgent" : "text-teal-dark"
                      }`}
                    >
                      {r.quote_unverified ? "Unverified quote" : "Verified"}
                    </span>
                  </div>
                  {r.source_quote && (
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      “{r.source_quote}”
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Warnings */}
      {draft.data.warnings.map((w, idx) => (
        <div
          key={idx}
          className="flex items-start gap-2 rounded-xl border border-urgent-border bg-urgent-bg px-3 py-2.5 text-xs text-urgent-ink"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgent" />
          <span>{w}</span>
        </div>
      ))}

      {/* Editable Steps List */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-bold tracking-widest text-ink-secondary uppercase">
            STEPS TO SLOT ({draft.data.steps.length})
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowMergeBox((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-ink-secondary hover:text-ink"
            >
              <GitMerge className="h-3.5 w-3.5 text-teal-dark" />
              Merge 2nd brief
            </button>
            <button
              type="button"
              onClick={handleAddStep}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-teal-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Add step
            </button>
          </div>
        </div>

        {/* Merge Second Brief Inline Drawer */}
        {showMergeBox && (
          <div className="rounded-xl border border-line bg-surface p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-ink">
              Merge a separate rubric or group milestone brief
            </p>
            <textarea
              rows={3}
              value={secondBrief}
              onChange={(e) => setSecondBrief(e.target.value)}
              placeholder="Paste the second document text (200+ chars)..."
              className="w-full rounded-lg border border-line bg-canvas p-2.5 text-xs text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMergeBox(false)}
                className="min-h-[34px] cursor-pointer px-3 text-xs font-semibold text-ink-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMerging}
                onClick={() => void handleMergeSecondBrief()}
                className="min-h-[34px] cursor-pointer rounded-lg bg-teal px-3.5 text-xs font-bold text-on-brand disabled:opacity-50"
              >
                {isMerging ? "Merging..." : "Extract & merge"}
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {draft.data.steps.map((step, idx) => (
            <div
              key={step.id}
              className="rounded-xl border border-line bg-surface p-3 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-[11px] font-bold text-ink-secondary">
                  {idx + 1}
                </span>

                <input
                  type="text"
                  value={step.title}
                  onChange={(e) =>
                    handleStepPatch(step.id, { title: e.target.value })
                  }
                  className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-ink focus:outline-none"
                />

                <div className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-canvas px-2 py-1">
                  <input
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.5}
                    value={step.est_hours}
                    onChange={(e) =>
                      handleStepPatch(step.id, {
                        est_hours: Math.max(0.5, Number(e.target.value) || 0.5),
                      })
                    }
                    className="w-11 bg-transparent text-right font-mono text-xs font-bold text-ink focus:outline-none"
                  />
                  <span className="font-mono text-[11px] font-semibold text-ink-subtle">
                    h
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pl-8">
                <div className="flex flex-wrap items-center gap-2">
                  {step.linked_criterion && (
                    <span className="text-[11px] text-ink-subtle">
                      {step.linked_criterion}
                    </span>
                  )}
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="Owner: Me"
                    value={step.owner ?? ""}
                    onChange={(e) =>
                      handleStepPatch(step.id, {
                        owner: e.target.value || undefined,
                      })
                    }
                    className="w-24 rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] text-ink-secondary"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move step up"
                    disabled={idx === 0}
                    onClick={() => handleMoveStep(idx, -1)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-muted disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move step down"
                    disabled={idx === draft.data.steps.length - 1}
                    onClick={() => handleMoveStep(idx, 1)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-muted disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete step"
                    onClick={() => handleRemoveStep(step.id)}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Deterministic Fit Preview + Primary CTA */}
      {fit && (
        <section className="space-y-2.5 pt-2">
          <div
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
              fit.unscheduledHours > 0
                ? "border-urgent-border bg-urgent-bg"
                : "border-line bg-surface"
            }`}
          >
            <span className="text-xs font-semibold text-ink">
              {!primaryDel?.date_confirmed || !primaryDel.due_date
                ? "Confirm due date above to preview free-gap fit"
                : fit.unscheduledHours > 0
                  ? `${fit.scheduledHours}h slotted · ${fit.unscheduledHours}h exceeds free capacity`
                  : `Fits in ${fit.gapCount} open gap(s)${
                      fit.lastSessionDate
                        ? ` before ${formatDisplayDate(fit.lastSessionDate)}`
                        : ""
                    }`}
            </span>
            <span
              className={`font-mono text-[11px] font-bold ${
                fit.unscheduledHours > 0 ? "text-urgent" : "text-teal-dark"
              }`}
            >
              {fit.unscheduledHours > 0 ? "Tight week" : "0 clashes"}
            </span>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSlotIntoSchedule}
            className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3.5 text-sm font-bold text-on-brand transition-colors hover:bg-teal-hover disabled:opacity-50"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
            {isSaving ? "Slotting..." : "Slot into my schedule"}
          </button>
        </section>
      )}
    </div>
  );
}
