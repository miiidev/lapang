import { LocalStorageRepository } from "@/lib/storage/localRepo";
import { StorageRepository } from "@/lib/storage/types";

let singletonRepo: StorageRepository | null = null;

/**
 * Single repository entry point for the entire UI.
 * When cloud sync (Supabase) is added later, swap or wrap this factory in one place.
 */
export function getStorageRepo(): StorageRepository {
  if (!singletonRepo) {
    singletonRepo = new LocalStorageRepository();
  }
  return singletonRepo;
}

export * from "@/lib/storage/types";
export * from "@/lib/storage/backup";
export * from "@/lib/storage/sampleData";
