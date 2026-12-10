import { z } from "zod";
import { PlanRecordSchema, TimetableDataSchema } from "@/lib/schedule/types";
import { MAX_PLANS_PER_USER, StorageRepository } from "@/lib/storage/types";

export const LapangBackupSchema = z.object({
  app: z.literal("lapang").default("lapang"),
  version: z.literal(1),
  exportedAt: z.string(),
  timetable: TimetableDataSchema.nullable(),
  plans: z.array(PlanRecordSchema).max(MAX_PLANS_PER_USER),
});

export type LapangBackup = z.infer<typeof LapangBackupSchema>;

export function getBackupFilename(todayStr: string): string {
  return `lapang-backup-${todayStr}.json`;
}

export async function exportBackup(
  repo: StorageRepository,
  nowIso: string = new Date().toISOString()
): Promise<LapangBackup> {
  const [timetableEnv, plans] = await Promise.all([
    repo.getTimetable(),
    repo.listPlans(),
  ]);

  return LapangBackupSchema.parse({
    app: "lapang",
    version: 1,
    exportedAt: nowIso,
    timetable: timetableEnv?.data ?? null,
    plans,
  });
}

export async function importBackup(
  repo: StorageRepository,
  rawJson: string
): Promise<{ restoredPlans: number; hasTimetable: boolean }> {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }

  const backup = LapangBackupSchema.parse(parsedJson);

  await repo.clearAll();
  if (backup.timetable) {
    await repo.saveTimetable(backup.timetable);
  }
  if (backup.plans.length > 0) {
    await repo.saveAllPlans(backup.plans);
  }

  return {
    restoredPlans: backup.plans.length,
    hasTimetable: Boolean(backup.timetable),
  };
}
