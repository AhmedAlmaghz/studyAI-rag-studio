/**
 * Ingestion service interface — top-level orchestration of the upload
 * pipeline. Coordinates existing-book detection, the full pipeline run,
 * book persistence, and audit logging.
 */
import type { IngestionUploadInput, IngestionResult, BookMeta } from "./types";

export interface IIngestionService {
    processUpload(input: IngestionUploadInput): Promise<IngestionResult>;
    checkBookExists(input: { countryId: string; gradeId: string; subjectId: string; title: string }): Promise<{
        exists: boolean;
        bookId?: string;
        version?: number;
    }>;
}
