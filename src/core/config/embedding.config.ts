/**
 * embedding.config.ts
 * ------------------------------------------------------------------
 * THE SINGLE SOURCE OF TRUTH for every embedding-related constant in
 * the entire project. No other file is allowed to hard-code these
 * values. Any change here implies a full re-embedding of all stored
 * content and must bump EMBEDDING_SCHEMA_VERSION.
 *
 * Mandated constraints (do not deviate):
 *  - Model:          gemini-embedding-2  (the SAME model used at query
 *                    time in the student Android app — must match exactly).
 *  - Dimensionality: 1536 (fixed). Never the model default of 3072,
 *                    which would exceed the Firestore Vector Search
 *                    2048-dimension ceiling and make index creation fail.
 *  - Ingestion task:  RETRIEVAL_DOCUMENT  (asymmetric question<->paragraph).
 *  - Query task:      RETRIEVAL_QUERY     (used only by the consumer app).
 * ------------------------------------------------------------------
 */
export const EMBEDDING_MODEL = "gemini-embedding-2" as const;

/** Fixed, immutable output dimensionality. Stored as Schema Version "v1". */
export const EMBEDDING_DIMENSIONS = 1536 as const;

/** Task type used while indexing curriculum chunks. Mandatory, never omit. */
export const EMBEDDING_TASK_INGESTION = "RETRIEVAL_DOCUMENT" as const;

/** Task type used by the student app when embedding a search query. */
export const EMBEDDING_TASK_QUERY = "RETRIEVAL_QUERY" as const;

/**
 * Schema version stamped onto every stored chunk (field: embeddingVersion).
 * Detects drift if the model/dimensions ever change without re-processing.
 * Changing this to "v2" triggers the full schema-migration re-embedding job
 * (see re-embedding strategy, section 8.B) into a SEPARATE collection.
 */
export const EMBEDDING_SCHEMA_VERSION = "v1" as const;

/**
 * Firestore Vector Search index configuration.
 * dimension MUST equal EMBEDDING_DIMENSIONS exactly.
 * gemini-embedding-2 vectors are L2-normalized for non-default dimensions,
 * so COSINE and DOT_PRODUCT are both valid; COSINE is the documented default.
 */
export const VECTOR_INDEX_CONFIG = {
    collectionGroup: "retrievalChunks",
    field: "embedding",
    dimension: EMBEDDING_DIMENSIONS,
    distanceMeasure: "COSINE" as const,
} as const;

/**
 * Hard runtime guard. Rejects any vector whose length != 1536 so a
 * misconfigured upstream call can never poison the index.
 */
export function assertEmbeddingDimension(vec: number[]): void {
    if (vec.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
            `Embedding dimension mismatch: expected ${EMBEDDING_DIMENSIONS}, got ${vec.length}. ` +
            `Refusing to persist — a wrong dimension breaks Firestore Vector Search.`,
        );
    }
}