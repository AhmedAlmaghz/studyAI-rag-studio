/**
 * Storage Admin — Domain service.
 *
 * Thin pass-through to the legacy `lib/service.ts` and
 * `lib/reembedding.ts` / `lib/fts-migration.ts` implementations.
 * Kept as its own class so the admin routes can resolve it from the
 * DI container and so a future storage backend can swap the
 * implementation in one place.
 */
import { runDriftCheck, reembedPending, runRetentionCleanup } from "@/lib/service";
import { planSchemaMigration } from "@/lib/reembedding";
import { runFtsMigration } from "@/lib/fts-migration";
import type { DriftRow } from "@/shared/storage/types";
import type { IStorageAdminService } from "../core/storage-admin.interface";
import type {
    DriftScanResult,
    ReembedResult,
    RetentionResult,
    MigrationPlan,
    FtsMigrationReport,
} from "../core/types";

export class StorageAdminService implements IStorageAdminService {
    async driftScan(): Promise<DriftScanResult> {
        const res = await runDriftCheck();
        return {
            rows: res.rows as DriftRow[],
            scanned: res.scanned,
        };
    }

    async reembed(bookId: string): Promise<ReembedResult> {
        return reembedPending(bookId);
    }

    async retention(retentionDays = 30): Promise<RetentionResult> {
        const res = await runRetentionCleanup(retentionDays);
        return {
            removedVersions: res.removedVersions,
            removedChunks: res.removedChunks,
            retentionDays,
        };
    }

    planSchemaMigration(target = "v2"): MigrationPlan {
        return planSchemaMigration(target);
    }

    async runFtsMigration(): Promise<FtsMigrationReport> {
        return runFtsMigration();
    }
}
