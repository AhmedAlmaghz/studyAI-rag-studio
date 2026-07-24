import { isFirestoreConfigured } from "@/shared/ai/firebase";
import { PostgresRepository } from "@/shared/storage/postgres";
import { FirestoreRepository } from "@/shared/storage/firestore";
import {
    getCachedRepo,
    setCachedRepo,
    resetRepoCache,
    getActiveBackendFlag,
} from "@/shared/storage-runtime";
import type { StorageRepository } from "@/shared/storage/types";
import { IS_SQLITE } from "@/shared/db/dialect";

export * from "@/shared/storage/types";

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