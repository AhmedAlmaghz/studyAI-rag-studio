/**
 * Stage D — embed.
 *
 * Chunks are embedded via the shared `AiClient`. The legacy pipeline
 * runner calls into `@/shared/ai/ai` directly; this stage re-exports
 * the public functions so the feature has a single import surface.
 */
export {
    embedOne,
    embedDocuments,
    aiMode,
    type EmbedBatchResult,
} from "@/shared/ai/ai";
