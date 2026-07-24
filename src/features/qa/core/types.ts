/**
 * Quality Assurance — Core types.
 *
 * The QA harness generates ~50 reference questions per book from the
 * node tree, then re-evaluates the retrieval pipeline (using
 * RETRIEVAL_QUERY embeddings) to measure hit-rate@5 and MRR.
 *
 * Public shapes:
 *   - `ReferenceQuestion` — one question + expected path.
 *   - `ReferenceQuestionRow` — as stored in the relational DB.
 *   - `QaRunResult` — full evaluation result with hit-rate, MRR, and
 *     a sample of (question, expected, top, hit) tuples.
 *   - `QaSampleEntry` — a single row in the `sample` array of the
 *     result.
 */
import type { ContentNode } from "@/shared/util/schemas";

export interface ReferenceQuestion {
    question: string;
    expectedPath: string;
}

export interface ReferenceQuestionRow {
    index: number;
    question: string;
    expectedPath: string | null;
}

export interface QaSampleEntry {
    q: string;
    expected: string | null;
    top: string | null;
    hit: boolean;
}

export interface QaRunResult {
    ok: boolean;
    evaluated: number;
    hitRateAt5: number;
    mrr: number;
    embeddingTask: string;
    sample: QaSampleEntry[];
    error?: string;
}

export interface QaNodeInput {
    id: string;
    title: string;
    type: string;
    path: string;
    content: string;
}

export type { ContentNode };
