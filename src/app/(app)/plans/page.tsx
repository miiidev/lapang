"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarArrowDown,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  PenLine,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ColorSwatchPicker } from "@/components/color-swatch-picker";
import { useLapang } from "@/components/providers/lapang-provider";
import { exportPlansToIcs } from "@/lib/calendar/ics";
import { COURSE_COLORS } from "@/lib/courseColors";
import {
  formatDisplayDate,
  formatDisplayTime,
  getTodayMY,
} from "@/lib/dates";
import { PlanRecord } from "@/lib/schedule/types";
import { saveReviewDraftSession } from "@/lib/storage/draft";
import { buildWhatsAppSummary } from "@/lib/whatsappSummary";

export default function PlansPage() {
  const router = useRouter();
  const {
    plans,
    isReady,
    toggleSessionDone,
    deletePlan,
    createPlan,
    updatePlanColor,
  } = useLapang();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedPlanId, setCopiedPlanId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function handleDownloadIcs(targetPlans: PlanRecord[], filename: string) {
    const ics = exportPlansToIcs(targetPlans);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded .ics calendar file");
  }

  async function handleCopyWhatsApp(plan: PlanRecord) {
    const text = buildWhatsAppSummary(plan, getTodayMY());
    try {
      await navigator.clipboard.writeText(text);
      // Confirm in place right on the button (UX Feedback #9)
      setCopiedPlanId(plan.id);
      window.setTimeout(() => {
        setCopiedPlanId((cur) => (cur === plan.id ? null : cur));
      }, 1800);
    } catch {
      toast.error("Clipboard permission denied");
    }
  }

  function handleEditInReview(plan: PlanRecord) {
    saveReviewDraftSession({
      planId: plan.id,
      title: plan.title,
      data: plan.data,
    });
    router.push("/review");
  }

  async function handleConfirmDelete(plan: PlanRecord) {
    setConfirmDeleteId(null);
    await deletePlan(plan.id);
    toast.success(`Deleted "${plan.title}"`, {
      action: {
        label: "Undo",
        onClick: () => {
          void createPlan({ title: plan.title, data: plan.data });
        },
      },
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] font-semibold tracking-widest text-teal-dark uppercase">
            ASSIGNMENT PLANS ({plans.length}/20)
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            Active Plans
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {plans.length > 0 && (
            <button
              type="button"
              onClick={() =>
                handleDownloadIcs(plans, `lapang-all-plans-${getTodayMY()}.ics`)
              }
              className="pressable inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-muted"
            >
              <CalendarArrowDown className="h-3.5 w-3.5 text-teal-dark" />
              Export all .ics
            </button>
          )}
          <Link
            href="/start"
            className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-teal px-3.5 py-2 text-xs font-bold text-on-brand hover:bg-teal-hover"
          >
            <Plus className="h-3.5 w-3.5" />
            New brief
          </Link>
        </div>
      </div>

      {!isReady ? (
        <div className="h-32 animate-pulse rounded-2xl border border-line bg-surface" />
      ) : plans.length === 0 ? (
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-2.5">
          <p className="text-sm font-bold text-ink">No assignment plans yet</p>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Paste an assignment brief or upload a PDF / DOCX to break it into
            conflict-free study blocks around your university timetable.
          </p>
          <Link
            href="/start"
            className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-teal-soft px-3.5 py-2 text-xs font-bold text-teal-dark"
          >
            <Plus className="h-3.5 w-3.5" />
            Add first brief
          </Link>
        </section>
      ) : (
        <div className="space-y-3">
          {plans.map((plan) => {
            const color = COURSE_COLORS[plan.data.color ?? "teal"];
            const due = plan.data.deliverables[0];
            const totalSteps = plan.data.steps.length;
            const doneSteps = plan.data.steps.filter((s) => s.done).length;
            const ratio = totalSteps > 0 ? doneSteps / totalSteps : 0;
            const isExpanded = expandedId === plan.id;
            const isCopied = copiedPlanId === plan.id;
            const isConfirmingDelete = confirmDeleteId === plan.id;

            return (
              <article
                key={plan.id}
                className="rounded-2xl border border-line bg-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                    style={{ backgroundColor: color.bg, color: color.ink }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: color.dot }}
                    />
                    {plan.data.shortLabel ?? plan.title}
                  </span>

                  {due?.due_date && (
                    <span className="font-mono text-[11px] font-semibold text-ink-secondary">
                      Due {formatDisplayDate(due.due_date)}
                      {due.due_time
                        ? ` · ${formatDisplayTime(due.due_time)}`
                        : ""}
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-base font-bold text-ink">{plan.title}</h2>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-[3px] bg-muted">
                    <div
                      style={{
                        transform: `scaleX(${ratio})`,
                        backgroundColor: color.dot,
                        transitionTimingFunction: "var(--ease-enter)",
                      }}
                      className="h-full w-full origin-left transition-transform duration-220"
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-ink-subtle">
                    <span>
                      {doneSteps}/{totalSteps} steps complete
                    </span>
                    <span>{plan.data.rubric.length} rubric criteria</span>
                  </div>
                </div>

                {/* Action Row with Inline Copy Morph */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsApp(plan)}
                      className={`pressable inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        isCopied
                          ? "border-teal bg-teal-soft text-teal-dark"
                          : "border-line bg-canvas text-ink hover:bg-muted"
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-teal-dark" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-teal-dark" />
                          WhatsApp
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadIcs(
                          [plan],
                          `lapang-${(plan.data.shortLabel ?? "plan").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`
                        )
                      }
                      className="pressable inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink hover:bg-muted"
                    >
                      <CalendarArrowDown className="h-3.5 w-3.5 text-teal-dark" />
                      .ics
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEditInReview(plan)}
                      className="pressable inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink hover:bg-muted"
                    >
                      <PenLine className="h-3.5 w-3.5 text-ink-secondary" />
                      Edit
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setExpandedId(isExpanded ? null : plan.id);
                    }}
                    className="pressable inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg bg-teal-soft px-3 py-1 text-xs font-bold text-teal-dark"
                  >
                    {isExpanded ? "Hide details" : "Steps & rubric"}
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Smooth Collapsible Details Panel (grid-template-rows: 0fr -> 1fr) */}
                <div
                  className="collapsible-grid"
                  data-open={isExpanded ? "true" : "false"}
                  inert={!isExpanded ? true : undefined}
                >
                  <div className="collapsible-inner">
                    <div className="space-y-4 border-t border-line pt-3">
                      <div className="space-y-2">
                        <h3 className="font-mono text-[10px] font-bold tracking-widest text-ink-secondary uppercase">
                          STEPS &amp; SLOTTED SESSIONS
                        </h3>
                        {plan.data.steps.map((step, sIdx) => (
                          <div
                            key={step.id}
                            className="rounded-xl border border-line bg-canvas p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs font-bold ${
                                  step.done
                                    ? "text-ink-subtle line-through"
                                    : "text-ink"
                                }`}
                              >
                                {sIdx + 1}. {step.title}
                                {step.owner ? (
                                  <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                                    @{step.owner}
                                  </span>
                                ) : null}
                              </p>
                              <span className="shrink-0 font-mono text-[11px] font-bold text-ink-secondary">
                                {step.est_hours}h
                              </span>
                            </div>

                            {step.sessions.length > 0 ? (
                              <ul className="space-y-1.5">
                                {step.sessions.map((sess) => (
                                  <li
                                    key={sess.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5"
                                  >
                                    <span className="min-w-0 font-mono text-[11px] leading-snug text-ink-secondary">
                                      <span className="block">
                                        {formatDisplayDate(sess.date)}
                                      </span>
                                      <span className="block whitespace-nowrap">
                                        {formatDisplayTime(sess.start)} –{" "}
                                        {formatDisplayTime(sess.end)}
                                      </span>
                                    </span>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {!sess.done && (
                                        <Link
                                          href={`/focus?planId=${encodeURIComponent(plan.id)}&stepId=${encodeURIComponent(step.id)}&sessionId=${encodeURIComponent(sess.id)}`}
                                          className="pressable inline-flex items-center gap-1 rounded bg-teal-soft px-2 py-0.5 text-[10px] font-bold text-teal-dark"
                                        >
                                          <Play className="h-2.5 w-2.5 fill-current" />
                                          Focus
                                        </Link>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleSessionDone(
                                            plan.id,
                                            step.id,
                                            sess.id
                                          )
                                        }
                                        className={`pressable cursor-pointer rounded px-2 py-0.5 text-[10px] font-bold ${
                                          sess.done
                                            ? "bg-teal-soft text-teal-dark"
                                            : "border border-line bg-canvas text-ink-secondary"
                                        }`}
                                      >
                                        {sess.done ? "Done ✓" : "Tick"}
                                      </button>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="font-mono text-[11px] text-urgent">
                                No sessions slotted ({step.unscheduled_hours}h
                                unscheduled)
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      {(plan.data.format_requirements.word_count ||
                        plan.data.format_requirements.citation_style ||
                        plan.data.format_requirements.other) && (
                        <div className="rounded-xl border border-line bg-canvas p-3 space-y-1 text-xs">
                          <p className="font-mono text-[10px] font-bold tracking-widest text-ink-secondary uppercase">
                            FORMAT REQUIREMENTS
                          </p>
                          {plan.data.format_requirements.word_count && (
                            <p className="text-ink">
                              <strong>Length:</strong>{" "}
                              {plan.data.format_requirements.word_count}
                            </p>
                          )}
                          {plan.data.format_requirements.citation_style && (
                            <p className="text-ink">
                              <strong>Citations:</strong>{" "}
                              {plan.data.format_requirements.citation_style}
                            </p>
                          )}
                          {plan.data.format_requirements.other && (
                            <p className="text-ink-secondary">
                              {plan.data.format_requirements.other}
                            </p>
                          )}
                        </div>
                      )}

                      {plan.data.rubric.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="font-mono text-[10px] font-bold tracking-widest text-ink-secondary uppercase">
                            MARKING RUBRIC
                          </h3>
                          <ul className="space-y-1.5">
                            {plan.data.rubric.map((r, rIdx) => (
                              <li
                                key={rIdx}
                                className="rounded-xl border border-line bg-canvas p-2.5 text-xs"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-ink">
                                    {r.criterion}
                                    {r.weight_percent !== null
                                      ? ` (${r.weight_percent}%)`
                                      : ""}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] font-bold uppercase ${
                                      r.quote_unverified
                                        ? "text-urgent"
                                        : "text-teal-dark"
                                    }`}
                                  >
                                    {r.quote_unverified
                                      ? "Unverified"
                                      : "Verified"}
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
                        </div>
                      )}

                      {/* Subject Color Customizer */}
                      <div className="rounded-xl border border-line bg-canvas p-3">
                        <ColorSwatchPicker
                          label="Subject color"
                          value={plan.data.color ?? "teal"}
                          onChange={async (nextColor) => {
                            await updatePlanColor(plan.id, nextColor);
                            toast.success(
                              `Updated color to ${COURSE_COLORS[nextColor].label}`
                            );
                          }}
                        />
                      </div>

                      {/* Two-Stage Inline Delete Guard (UX Feedback #10) */}
                      <div className="flex items-center justify-end gap-2 pt-1">
                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(plan.id)}
                            className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 py-1.5 text-xs font-bold text-danger-ink"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete plan
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(plan)}
                              className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-xs font-bold text-on-brand"
                            >
                              Confirm delete plan
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="pressable inline-flex cursor-pointer items-center rounded-lg border border-danger-border bg-surface px-3 py-1.5 text-xs font-semibold text-danger-ink"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
