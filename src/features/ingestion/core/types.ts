/**
 * Ingestion — Core types.
 *
 * Re-exports the canonical types from `@/shared/util/schemas` and defines
 * the input shapes consumed by the pipeline runner.
 */
import type { ContentNode, RetrievalChunk, StageResult, ValidationFinding, BookStats } from "@/shared/util/schemas";

/* ----------------------------- public types ----------------------------- */

export interface BookMeta {
    countryId: string;
    gradeId: string;
    subjectId: string;
    title: string;
    version: number;
}

export interface SourceFile {
    fileName: string;
    content: string;
}

export interface PipelineHooks {
    onStage?: (stage: StageResult) => void;
    onEmbedProgress?: (done: number, total: number) => void;
    onEnrichProgress?: (done: number, total: number) => void;
}

export interface PipelineOptions {
    hooks?: PipelineHooks;
    /** When false, Stage D is skipped and chunks get empty embeddings (used by the
     *  incremental re-embedding path, which reuses old vectors for unchanged chunks). */
    embed?: boolean;
}

export interface PipelineResult {
    nodes: ContentNode[];
    chunks: RetrievalChunk[];
    stageResults: StageResult[];
    findings: ValidationFinding[];
    embeddingTokens: number;
}

export interface ValidationResult {
    findings: ValidationFinding[];
    status: StageResult["status"];
    warnings: string[];
    errors: string[];
}

export interface IngestionUploadInput {
    countryId: string;
    gradeId: string;
    subjectId: string;
    title: string;
    files: { fileName: string; content: string }[];
    /** If a book exists: "bump" (new version) | "incremental" (reuse vectors). */
    mode?: "bump" | "incremental";
}

export interface IngestionResult {
    bookId: string;
    status: string;
    version: number;
    nodes: number;
    chunks: number;
    findings: number;
}

export type { ContentNode, RetrievalChunk, StageResult, ValidationFinding, BookStats };
