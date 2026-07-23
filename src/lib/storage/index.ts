import { isFirestoreConfigured } from "@/lib/firebase";
import { PostgresRepository } from "@/lib/storage/postgres";
import { FirestoreRepository } from "@/lib/storage/firestore";
import {
  getCachedRepo,
  setCachedRepo,
  resetRepoCache,
  getActiveBackendFlag,
} from "@/lib/storage-runtime";
import type { StorageRepository } from "@/lib/storage/types";
import { IS_SQLITE } from "@/db/dialect";

export * from "@/lib/storage/types";

/**
 * Backend selection.
 *  - The admin chooses the backend in Settings (default: Firestore).
 *  - Firestore is used only when it is actually configured (creds present);
 *    otherwise we transparently fall back to the SQL backend so the app never
 *    breaks.
 *  - The SQL backend (PostgresRepository) drives whichever Drizzle dialect is
 *    live (SQLite locally / PostgreSQL in production) and reports that.
 */
export function getRepository(): StorageRepository {
  const cached = getCachedRepo();
  if (cached) return cached;

  const choice = getActiveBackendFlag();
  const useFirestore = choice === "firestore" && isFirestoreConfigured();
  let repo: StorageRepository;
  try {
    repo = useFirestore ? new FirestoreRepository() : new PostgresRepository();
  } catch {
    // Firestore constructor throws if unconfigured — fall back to SQL.
    repo = new PostgresRepository();
  }
  setCachedRepo(repo);
  return repo;
}

export function currentBackend(): "firestore" | "postgres" | "sqlite" {
  return getRepository().backend();
}

export { resetRepoCache, IS_SQLITE };
