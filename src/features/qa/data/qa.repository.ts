/**
 * QA — Data layer.
 *
 * Owns the `reference_questions` table (persisted in the relational
 * DB) and the read access to the chunk vectors used for retrieval
 * evaluation.
 */
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/db";
import { referenceQuestions, chunks as chunksTable } from "@/db/schema";
import type { RetrievalChunk } from "@/shared/util/schemas";
import type { ReferenceQuestion, ReferenceQuestionRow } from "../core/types";

export class QaRepository {
    /** Persist the reference questions (replaces any existing rows). */
    async saveQuestions(
        bookId: string,
        questions: ReferenceQuestion[],
    ): Promise<number> {
        await db.delete(referenceQuestions).where(eq(referenceQuestions.bookId, bookId));
        const rows = questions.slice(0, 50).map((q, index) => ({
            bookId,
            index,
            question: q.question,
            expectedPath: q.expectedPath,
        }));
        if (rows.length) {
            // insert in chunks to respect param limits
            for (let i = 0; i < rows.length; i += 50) {
                await db.insert(referenceQuestions).values(rows.slice(i, i + 50));
            }
        }
        return rows.length;
    }

    /** List the persisted reference questions for a book. */
    async listQuestions(bookId: string): Promise<ReferenceQuestionRow[]> {
        const rows = await db
            .select()
            .from(referenceQuestions)
            .where(eq(referenceQuestions.bookId, bookId))
            .orderBy(referenceQuestions.index);
        return rows.map((r) => ({
            index: r.index,
            question: r.question,
            expectedPath: r.expectedPath,
        }));
    }

    /**
     * Fetch the LATEST version's chunks (with full embeddings) for
     * retrieval evaluation. We bypass the storage repository's
     * `listChunks` because that returns `LiteChunk` (no vector).
     */
    async loadActiveVersionChunks(bookId: string): Promise<RetrievalChunk[]> {
        // ====== DIAGNOSTIC START ======
        const allChunksForBook = await db
            .select()
            .from(chunksTable)
            .where(eq(chunksTable.bookId, bookId));
        const versionSet = new Set(allChunksForBook.map((r) => r.version));
        const withEmbedding = allChunksForBook.filter((r) => r.embedding && Array.isArray(r.embedding) && r.embedding.length > 0);
        const withFullEmbedding = withEmbedding.filter((r) => r.embedding !== null && r.embedding.length === 1536);
        console.log(`[QA-DIAG-DB] Book ${bookId}:`);
        console.log(`[QA-DIAG-DB] All chunks for book: ${allChunksForBook.length}`);
        console.log(`[QA-DIAG-DB] Distinct versions in DB: [${Array.from(versionSet).join(", ")}]`);
        console.log(`[QA-DIAG-DB] Chunks with non-empty embedding: ${withEmbedding.length}`);
        console.log(`[QA-DIAG-DB] Chunks with 1536-dim embedding: ${withFullEmbedding.length}`);
        if (allChunksForBook.length > 0) {
            const sample = allChunksForBook.slice(0, 2).map((r) => ({
                id: (r as Record<string, unknown>).id ?? (r as Record<string, unknown>).chunkId,
                version: r.version,
                hasEmbedding: Array.isArray(r.embedding),
                embeddingLength: Array.isArray(r.embedding) ? r.embedding.length : 0,
            }));
            console.log(`[QA-DIAG-DB] Sample chunks:`, JSON.stringify(sample, null, 2));
        }
        // ====== DIAGNOSTIC END ======

        const maxRow = await db
            .select({ v: sql<number>`max(${chunksTable.version})` })
            .from(chunksTable)
            .where(eq(chunksTable.bookId, bookId));
        const activeVersion = (maxRow[0]?.v as number | undefined) ?? undefined;
        console.log(`[QA-DIAG-DB] Active version resolved: ${activeVersion}`);

        const rows = await db
            .select()
            .from(chunksTable)
            .where(
                activeVersion != null
                    ? and(eq(chunksTable.bookId, bookId), eq(chunksTable.version, activeVersion))
                    : eq(chunksTable.bookId, bookId),
            );
        console.log(`[QA-DIAG-DB] Rows after version filter: ${rows.length}`);
        const filtered = rows.filter((r) => r.embedding && r.embedding.length === 1536);
        console.log(`[QA-DIAG-DB] Rows after 1536-dim filter: ${filtered.length}`);
        return filtered.map((r) => ({ ...(r as unknown as RetrievalChunk), embedding: r.embedding as number[] }));
    }
}
