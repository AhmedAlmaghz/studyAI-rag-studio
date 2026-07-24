/**
 * Stage B — enrich.
 *
 * LLM enrichment: each logical section gets keywords, type, and a short
 * summary (used downstream for ranking and filtering). The legacy
 * implementation lives in `@/shared/ai/ai`; the stage file re-exports
 * the public functions so the call graph remains explicit.
 */
export {
    enrichSection,
    enrichSections,
    type EnrichmentInput,
    type EnrichmentOutput,
} from "@/shared/ai/ai";
