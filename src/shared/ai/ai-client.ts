/**
 * AI client — DI-friendly injection surface.
 *
 * Features (search, ingestion, qa) depend on the AI subsystem through this
 * interface so they can be wired via the DI container without importing
 * the heavier `ai.ts` module directly into their constructor type. The
 * default implementation is {@link createAiClient} which wraps the
 * module-level functions exported by `@/shared/ai/ai`.
 *
 * Keeping this in a separate file also avoids a circular import: features
 * import `AiClient` and `createAiClient` from here, while the concrete
 * `ai.ts` module stays a leaf (no feature dependencies).
 */
import {
    embedQuery,
    embedOne,
    embedDocuments,
    aiMode,
    type EmbedBatchResult,
} from "./ai";

export interface AiClient {
    embedQuery(text: string): Promise<number[]>;
    embedOne(
        text: string,
        taskType?: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
    ): Promise<number[]>;
    embedDocuments(
        texts: string[],
        onProgress?: (done: number, total: number) => void,
    ): Promise<EmbedBatchResult>;
    aiMode(): "live" | "mock";
}

/** Default AI client — wraps the module-level functions. */
export function createAiClient(): AiClient {
    return {
        embedQuery,
        embedOne,
        embedDocuments,
        aiMode,
    };
}
