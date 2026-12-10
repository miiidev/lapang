import { z } from "zod";
import {
  PlanData,
  PlanRecord,
  PlanRecordSchema,
  TimetableData,
  TimetableDataSchema,
} from "@/lib/schedule/types";

export const MAX_PLANS_PER_USER = 20;

export const TimetableEnvelopeSchema = z.object({
  data: TimetableDataSchema,
  rev: z.number().int().min(1).default(1),
  updatedAt: z.string(),
});

export type TimetableEnvelope = z.infer<typeof TimetableEnvelopeSchema>;

export class RevisionConflictError extends Error {
  readonly currentRev: number;
  readonly expectedRev: number;

  constructor(entity: string, expectedRev: number, currentRev: number) {
    super(
      `${entity} was updated in another tab or device (expected rev ${expectedRev}, found rev ${currentRev}).`
    );
    this.name = "RevisionConflictError";
    this.expectedRev = expectedRev;
    this.currentRev = currentRev;
  }
}

export class PlanLimitError extends Error {
  constructor(limit: number = MAX_PLANS_PER_USER) {
    super(`Maximum of ${limit} active plans reached. Archive or delete an older plan first.`);
    this.name = "PlanLimitError";
  }
}

/**
 * Cloud-ready async persistence contract.
 * Implemented by LocalStorageRepository (offline default) and FirebaseStorageRepository (Firestore cloud sync).
 */
export interface StorageRepository {
  readonly mode: "local" | "firebase";

  getTimetable(): Promise<TimetableEnvelope | null>;
  saveTimetable(
    data: TimetableData,
    opts?: { expectedRev?: number }
  ): Promise<TimetableEnvelope>;

  listPlans(): Promise<PlanRecord[]>;
  getPlan(id: string): Promise<PlanRecord | null>;
  createPlan(input: {
    id?: string;
    title: string;
    data: PlanData;
  }): Promise<PlanRecord>;
  updatePlan(
    id: string,
    patch: { title?: string; data?: PlanData },
    opts?: { expectedRev?: number }
  ): Promise<PlanRecord>;
  saveAllPlans(plans: PlanRecord[]): Promise<PlanRecord[]>;
  deletePlan(id: string): Promise<void>;

  clearAll(): Promise<void>;
}

export { PlanRecordSchema };
