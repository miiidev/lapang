import { PlanReviewDraft } from "@/lib/ai/toPlanData";

const DRAFT_KEY = "lapang:v1:review_draft";

export function saveReviewDraftSession(draft: PlanReviewDraft): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

export function loadReviewDraftSession(): PlanReviewDraft | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(DRAFT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PlanReviewDraft;
  } catch {
    return null;
  }
}

export function clearReviewDraftSession(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(DRAFT_KEY);
}
