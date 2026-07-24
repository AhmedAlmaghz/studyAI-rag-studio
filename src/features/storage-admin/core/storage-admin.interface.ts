/**
 * Storage Admin — Public service contract.
 *
 * Wraps the drift-scan, reembed, retention, and FTS-migration
 * operations that used to be inline in `lib/service.ts` and
 * `lib/reembedding.ts`. The implementation in `domain/` calls
 * through to the legacy `lib/` modules so we don't duplicate
 * the storage logic.
 */
import type {
    DriftScanResult,
    ReembedResult,
    RetentionResult,
    MigrationPlan,
    FtsMigrationReport,
} from "./types";

export interface IStorageAdminService {
    /** Silent-drift scan (Section 8.D). */
    driftScan(): Promise<DriftScanResult>;

    /** Re-embed one book's pending chunks (Section 8.C). */
    reembed(bookId: string): Promise<ReembedResult>;

    /** Purge INACTIVE-version nodes+chunks older than N days (Section 6). */
    retention(retentionDays?: number): Promise<RetentionResult>;

    /** Plan a schema (embedding-version) migration (Section 8.B). */
    planSchemaMigration(target?: string): MigrationPlan;

    /** Run the FTS infrastructure migration (idempotent). */
    runFtsMigration(): Promise<FtsMigrationReport>;
}
