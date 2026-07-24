/* ----------------------------- Shared Types ----------------------------- */

export type SearchMode = "keyword" | "semantic" | "hybrid";

export interface ChunkHit {
    chunkId: string;
    bookId: string;
    bookTitle: string;
    text: string;
    contextualSummary: string;
    keywords: string[];
    sectionType: string;
    pageNumber: number | null;
    countryId: string;
    gradeId: string;
    subjectId: string;
    score: number;
    /** Optional server-computed snippet (Phase 3). */
    snippet?: string;
    /** Optional match positions inside the snippet (offsets in the original `text`). */
    matchPositions?: number[];
    /** Source channels that contributed to this hit's score (e.g. ["keyword","semantic"]). */
    sources?: string[];
    /** Optional fused RRF score (alias of `score` when RRF was applied). */
    rrfScore?: number;
}

export interface NodeHit {
    nodeId: string;
    bookId: string;
    bookTitle: string;
    title: string;
    content: string;
    type: string;
    path: string;
    pageNumber: number | null;
    score: number;
    /** Optional server-computed snippet (Phase 3). */
    snippet?: string;
    /** Match positions inside the snippet (offsets in `content`). */
    matchPositions?: number[];
}

export interface SearchStats {
    totalCandidatesFetched?: number;
    totalAfterFilter?: number;
    totalWithEmbeddings?: number;
    emptyOrShortEmbeddings?: number;
    /** For Firestore backend: which path produced the results. */
    backend?: "vector_index" | "in_memory";
}

export interface Results {
    /** Phase 3 canonical names. */
    chunks?: ChunkHit[];
    nodes?: NodeHit[];
    /** Back-compat aliases (Phase 1–2 shape). */
    chunkHits?: ChunkHit[];
    nodeHits?: NodeHit[];
    mode: SearchMode;
    modeUsed: SearchMode;
    total: number;
    /** Phase 3 canonical name. */
    searchTimeMs?: number;
    /** Back-compat alias. */
    tookMs?: number;
    fellBack: boolean;
    error?: string;
    stats?: SearchStats;
}

export interface HistoryEntry {
    q: string;
    ts: number;
}

/* ----------------------------- Shared Constants ----------------------------- */

export const SECTION_LABELS: Record<string, string> = {
    explanation: "شرح",
    exercise: "تمرين",
    activity: "نشاط",
    tip: "نصيحة",
    illustration: "وسيلة إيضاح",
    definition: "تعريف",
    example: "مثال",
    summary: "ملخص",
    intro: "مقدمة",
    other: "أخرى",
};
