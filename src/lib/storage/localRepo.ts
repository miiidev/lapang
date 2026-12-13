import { z } from "zod";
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

export interface KeyValueDriver {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryDriver(): KeyValueDriver {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

function getDefaultDriver(): KeyValueDriver {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return createMemoryDriver();
}

const TIMETABLE_KEY = "lapang:v1:timetable";
const PLANS_KEY = "lapang:v1:plans";
const PlansArraySchema = z.array(PlanRecordSchema);

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Local-first implementation of StorageRepository.
 * Mirrors Postgres jsonb + rev concurrency semantics so swapping to FirebaseStorageRepository requires zero UI changes.
 */
export class LocalStorageRepository implements StorageRepository {
  readonly mode = "local" as const;
  private readonly driver: KeyValueDriver;
  private readonly nowIso: () => string;

  constructor(opts?: { driver?: KeyValueDriver; nowIso?: () => string }) {
    this.driver = opts?.driver ?? getDefaultDriver();
    this.nowIso = opts?.nowIso ?? (() => new Date().toISOString());
  }

  async getTimetable(): Promise<TimetableEnvelope | null> {
    const raw = this.driver.getItem(TIMETABLE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const result = TimetableEnvelopeSchema.safeParse(parsed);
      return result.success ? result.data : null;
    } catch {
      return null;
    }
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
    this.driver.setItem(TIMETABLE_KEY, JSON.stringify(next));
    return next;
  }

  private readPlansSync(): PlanRecord[] {
    const raw = this.driver.getItem(PLANS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      const result = PlansArraySchema.safeParse(parsed);
      return result.success ? result.data : [];
    } catch {
      return [];
    }
  }

  private writePlansSync(plans: PlanRecord[]): void {
    this.driver.setItem(PLANS_KEY, JSON.stringify(plans));
  }

  async listPlans(): Promise<PlanRecord[]> {
    const plans = this.readPlansSync();
    return [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getPlan(id: string): Promise<PlanRecord | null> {
    const plans = this.readPlansSync();
    return plans.find((p) => p.id === id) ?? null;
  }

  async createPlan(input: {
    id?: string;
    title: string;
    data: PlanData;
  }): Promise<PlanRecord> {
    const plans = this.readPlansSync();
    if (plans.length >= MAX_PLANS_PER_USER) {
      throw new PlanLimitError(MAX_PLANS_PER_USER);
    }

    const now = this.nowIso();
    const record: PlanRecord = PlanRecordSchema.parse({
      id: input.id ?? makeId(),
      title: input.title,
      data: PlanDataSchema.parse(input.data),
      rev: 1,
      createdAt: now,
      updatedAt: now,
    });

    this.writePlansSync([record, ...plans.filter((p) => p.id !== record.id)]);
    return record;
  }

  async updatePlan(
    id: string,
    patch: { title?: string; data?: PlanData },
    opts?: { expectedRev?: number }
  ): Promise<PlanRecord> {
    const plans = this.readPlansSync();
    const idx = plans.findIndex((p) => p.id === id);
    if (idx === -1) {
      throw new Error(`Plan "${id}" not found.`);
    }

    const current = plans[idx];
    if (opts?.expectedRev !== undefined && current.rev !== opts.expectedRev) {
      throw new RevisionConflictError("Plan", opts.expectedRev, current.rev);
    }

    const updated: PlanRecord = PlanRecordSchema.parse({
      ...current,
      title: patch.title !== undefined ? patch.title : current.title,
      data:
        patch.data !== undefined
          ? PlanDataSchema.parse(patch.data)
          : current.data,
      rev: current.rev + 1,
      updatedAt: this.nowIso(),
    });

    const next = [...plans];
    next[idx] = updated;
    this.writePlansSync(next);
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
    this.writePlansSync(validated);
    return validated;
  }

  async deletePlan(id: string): Promise<void> {
    const plans = this.readPlansSync();
    this.writePlansSync(plans.filter((p) => p.id !== id));
  }

  async clearAll(): Promise<void> {
    this.driver.removeItem(TIMETABLE_KEY);
    this.driver.removeItem(PLANS_KEY);
  }
}
