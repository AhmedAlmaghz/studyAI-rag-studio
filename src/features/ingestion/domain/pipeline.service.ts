/**
 * Ingestion — Pipeline service.
 *
 * Implements {@link IPipelineService} by delegating to the existing
 * `runPipeline` runner in `@/lib/pipeline` (the original implementation
 * already factors cleanly into stages A→E; the per-stage files in
 * `stages/` are thin re-exports for callers that want to invoke a single
 * stage in isolation — e.g. the incremental re-embedding job).
 *
 * The split into `stages/` is purely organizational: each stage file
 * re-exports the underlying helper(s) from the legacy module so the
 * call graph remains the same and the migration is non-breaking.
 */
import {
    runPipeline,
    runValidation,
    SPLIT_BYTES,
    type PipelineOptions,
    type PipelineResult,
    type BookMeta,
    type SourceFile,
    type ValidationResult,
} from "@/lib/pipeline";
import type { IPipelineService } from "../core/pipeline.interface";
import type { AiClient } from "@/shared/ai/ai-client";

export class PipelineService implements IPipelineService {
    // AiClient is currently unused here (the underlying runner takes the
    // global Gemini client implicitly), but we keep the dependency in the
    // constructor so the DI container can wire it and a future refactor
    // can pass the AI client through without changing the call sites.
    constructor(private readonly ai?: AiClient) {
        void this.ai;
    }

    async run(
        meta: BookMeta,
        files: SourceFile[],
        opts?: PipelineOptions,
    ): Promise<PipelineResult> {
        return runPipeline(meta, files, opts);
    }

    validate(
        nodes: Parameters<typeof runValidation>[0],
        chunks: Parameters<typeof runValidation>[1],
        checkEmbedding: boolean,
    ): ValidationResult {
        return runValidation(nodes, chunks, checkEmbedding);
    }
}

export { SPLIT_BYTES };
