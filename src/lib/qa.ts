/**
 * Re-export shim — `src/lib/qa.ts` is now a thin delegate to the
 * `features/qa` module. New code should import directly from
 * `@/features/qa/...`; this shim is kept for backwards compatibility
 * during the migration.
 */
export {
    generateReferenceQuestions,
    saveReferenceQuestions,
    listReferenceQuestions,
    cosine,
} from "@/features/qa/domain/qa.service";
export type {
    ReferenceQuestion,
    ReferenceQuestionRow,
    QaRunResult,
    QaSampleEntry,
} from "@/features/qa/core/types";
export type { IQaService } from "@/features/qa/core/qa.interface";
