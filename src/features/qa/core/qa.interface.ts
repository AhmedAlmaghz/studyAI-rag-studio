/**
 * QA service — public contract for the quality assurance harness.
 */
import type {
    ReferenceQuestion,
    ReferenceQuestionRow,
    QaRunResult,
} from "./types";

export interface IQaService {
    /** Generate ~50 reference questions from a node tree. */
    generate(nodes: Array<{ id: string; title: string; type: string; path: string; content: string }>): ReferenceQuestion[];

    /** Persist the reference questions to the relational DB. */
    saveQuestions(bookId: string, questions: ReferenceQuestion[]): Promise<number>;

    /** List the persisted reference questions for a book. */
    listQuestions(bookId: string): Promise<ReferenceQuestionRow[]>;

    /** Re-run the retrieval evaluation: hit-rate@5 + MRR. */
    runEvaluation(bookId: string): Promise<QaRunResult>;

    /** Generate + save (caller-side convenience). */
    regenerate(bookId: string): Promise<{ ok: boolean; generated: number; error?: string }>;
}
