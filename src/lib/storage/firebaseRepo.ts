import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  PlanData,
  PlanDataSchema,
  PlanRecord,
  PlanRecordSchema,
  TimetableData,
  TimetableDataSchema,
} from "@/lib/schedule/types";
import {
  MAX_PLANS_PER_USER,
  PlanLimitError,
  RevisionConflictError,
  StorageRepository,
  TimetableEnvelope,
  TimetableEnvelopeSchema,
} from "@/lib/storage/types";

function makeId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Removes undefined values recursively before writing to Firestore
 * (Firestore rejects explicit `undefined` fields).
 */
function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Cloud Firestore implementation of StorageRepository.
 * Paths (strictly owner-scoped by firestore.rules):
 * - users/{uid}/private/timetable
 * - users/{uid}/plans/{planId}
 */
export class FirebaseStorageRepository implements StorageRepository {
  readonly mode = "firebase" as const;
  private readonly db: Firestore;
  private readonly uid: string;
  private readonly nowIso: () => string;

  constructor(params: {
    db: Firestore;
    uid: string;
    nowIso?: () => string;
  }) {
    this.db = params.db;
    this.uid = params.uid;
    this.nowIso = params.nowIso ?? (() => new Date().toISOString());
  }

  private timetableDocRef() {
    return doc(this.db, "users", this.uid, "private", "timetable");
  }

  private plansCollectionRef() {
    return collection(this.db, "users", this.uid, "plans");
  }

  private planDocRef(planId: string) {
    return doc(this.db, "users", this.uid, "plans", planId);
  }

  async getTimetable(): Promise<TimetableEnvelope | null> {
    const snap = await getDoc(this.timetableDocRef());
    if (!snap.exists()) return null;
    const parsed = TimetableEnvelopeSchema.safeParse(snap.data());
    return parsed.success ? parsed.data : null;
  }

  async saveTimetable(
    data: TimetableData,
    opts?: { expectedRev?: number }
  ): Promise<TimetableEnvelope> {
    const validated = TimetableDataSchema.parse(data);
    const existing = await this.getTimetable();

    if (
      existing &&
      opts?.expectedRev !== undefined &&
      existing.rev !== opts.expectedRev
    ) {
      throw new RevisionConflictError(
        "Timetable",
        opts.expectedRev,
        existing.rev
      );
    }

    const next: TimetableEnvelope = {
      data: validated,
      rev: existing ? existing.rev + 1 : 1,
      updatedAt: this.nowIso(),
    };
    await setDoc(this.timetableDocRef(), stripUndefined(next));
    return next;
  }

  async listPlans(): Promise<PlanRecord[]> {
    const snap = await getDocs(this.plansCollectionRef());
    const plans: PlanRecord[] = [];
    for (const d of snap.docs) {
      const parsed = PlanRecordSchema.safeParse(d.data());
      if (parsed.success) plans.push(parsed.data);
    }
    return plans.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getPlan(id: string): Promise<PlanRecord | null> {
    const snap = await getDoc(this.planDocRef(id));
    if (!snap.exists()) return null;
    const parsed = PlanRecordSchema.safeParse(snap.data());
    return parsed.success ? parsed.data : null;
  }

  async createPlan(input: {
    id?: string;
    title: string;
    data: PlanData;
  }): Promise<PlanRecord> {
    const existing = await this.listPlans();
    const id = input.id ?? makeId();
    const isOverwrite = existing.some((p) => p.id === id);
    if (!isOverwrite && existing.length >= MAX_PLANS_PER_USER) {
      throw new PlanLimitError(MAX_PLANS_PER_USER);
    }

    const now = this.nowIso();
    const record = PlanRecordSchema.parse({
      id,
      title: input.title,
      data: PlanDataSchema.parse(input.data),
      rev: 1,
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(this.planDocRef(record.id), stripUndefined(record));
    return record;
  }

  async updatePlan(
    id: string,
    patch: { title?: string; data?: PlanData },
    opts?: { expectedRev?: number }
  ): Promise<PlanRecord> {
    const current = await this.getPlan(id);
    if (!current) {
      throw new Error(`Plan "${id}" not found.`);
    }

    if (opts?.expectedRev !== undefined && current.rev !== opts.expectedRev) {
      throw new RevisionConflictError("Plan", opts.expectedRev, current.rev);
    }

    const updated = PlanRecordSchema.parse({
      ...current,
      title: patch.title !== undefined ? patch.title : current.title,
      data:
        patch.data !== undefined
          ? PlanDataSchema.parse(patch.data)
          : current.data,
      rev: current.rev + 1,
      updatedAt: this.nowIso(),
    });

    await setDoc(this.planDocRef(id), stripUndefined(updated));
    return updated;
  }

  async saveAllPlans(plans: PlanRecord[]): Promise<PlanRecord[]> {
    if (plans.length > MAX_PLANS_PER_USER) {
      throw new PlanLimitError(MAX_PLANS_PER_USER);
    }
    const now = this.nowIso();
    const validated = plans.map((p) =>
      PlanRecordSchema.parse({
        ...p,
        rev: p.rev + 1,
        updatedAt: now,
      })
    );

    const batch = writeBatch(this.db);
    for (const p of validated) {
      batch.set(this.planDocRef(p.id), stripUndefined(p));
    }
    await batch.commit();
    return validated;
  }

  async deletePlan(id: string): Promise<void> {
    await deleteDoc(this.planDocRef(id));
  }

  async clearAll(): Promise<void> {
    const existing = await this.listPlans();
    const batch = writeBatch(this.db);
    batch.delete(this.timetableDocRef());
    for (const p of existing) {
      batch.delete(this.planDocRef(p.id));
    }
    await batch.commit();
  }
}
