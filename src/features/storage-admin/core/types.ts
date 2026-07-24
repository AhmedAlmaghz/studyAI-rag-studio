/**
 * Storage Admin — Core types.
 *
 * Pure data shapes used by the drift / reembed / retention /
 * FTS-migration endpoints. The implementations live in
 * `domain/`; the routes in `api/` are thin POST/GET handlers
 * that delegate to them.
 */
import type { DriftRow } from "@/shared/storage/types";
import type { MigrationPlan } from "@/lib/reembedding";
import type { FtsMigrationReport } from "@/lib/fts-migration";

/** Result of a drift scan (Section 8.D). */
export interface DriftScanResult {
    rows: DriftRow[];
    scanned: number;
}

/** Result of an on-demand re-embed of one book's pending chunks. */
export interface ReembedResult {
    processed: number;
    chunkIds: string[];
}

/** Result of a retention cleanup pass. */
export interface RetentionResult {
    removedVersions: number;
    removedChunks: number;
    retentionDays: number;
}

export type { MigrationPlan, FtsMigrationReport };
