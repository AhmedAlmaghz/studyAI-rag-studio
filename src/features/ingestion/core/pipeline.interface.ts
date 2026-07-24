/**
 * Pipeline service interface — the public contract for the multi-stage
 * ingestion pipeline (parse → enrich → build → embed → validate).
 */
import type { BookMeta, SourceFile, PipelineResult, ValidationResult, ValidationFinding, PipelineOptions } from "./types";

export interface IPipelineService {
    run(
        meta: BookMeta,
        files: SourceFile[],
        opts?: PipelineOptions,
    ): Promise<PipelineResult>;
    validate(nodes: unknown, chunks: unknown, checkEmbedding: boolean): Promise<ValidationResult> | ValidationResult;
}
