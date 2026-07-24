import { eq, and, sql, lt, not, inArray, like, isNotNull, desc } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { db } from "@/shared/db";
import { IS_SQLITE } from "@/shared/db/dialect";
import {
    books,
    bookVersions,
    nodes as nodesTable,
    chunks as chunksTable,
    stageResults as stageTable,
    auditLogs,
} from "@/shared/db/schema";
import type { ContentNode, RetrievalChunk, StageResult, ValidationFinding } from "@/shared/util/schemas";
import type {
    BookDTO,
    SaveInput,
    StorageRepository,
    LiteChunk,
    AuditEntry,
    DriftRow,
    GlobalStats,
    SearchHit,
    SearchFilters,
    NodeSearchHit,
    SemanticSearchStats,
    BookSummary,
} from "@/shared/storage/types";
import {
    buildChunkSearchText,
    buildFts5Query,
    buildNodeSearchText,
    buildTsQuery,
    normalizeForSearch,
} from "@/shared/ui/arabic-text";
import { EMBEDDING_DIMENSIONS } from "@/core/config/embedding.config";

/** Max candidates fetched by semantic search before RRF picks the top-K. */
const SEMANTIC_CANDIDATE_LIMIT = 5000;

/**
 * L2-normalize a vector in-place. Returns the new norm (or 0 if the vector is
 * degenerate). On a zero-norm vector the original array is left unchanged and
 * the function returns null so callers can guard against bad inputs.
 */
function l2Normalize(vec: number[]): number[] | null {
    let norm = 0;
    for (const v of vec) norm += v * v;
    norm = Math.sqrt(norm);
    if (norm === 0) return null;
    for (let i = 0; i < vec.length; i++) vec[i] = vec[i] / norm;
    return vec;
}



/** Simple relevance score for keyword search: phrase match + term frequency. */
function keywordScore(query: string, text: string): number {
    const q = query.trim().toLowerCase();
    const t = text.toLowerCase();
    if (!q) return 0;
    let score = 0;
    if (t.includes(q)) score += 5; // whole-phrase match
    const terms = q.split(/\s+/).filter((w) => w.length > 1);
    for (const term of terms) {
        const count = t.split(term).length - 1;
        score += count;
    }
    return score;
}

/* ---------------- Phase 2: full-text search helpers ---------------- */

/**
 * Whether the SQLite FTS5 virtual table for chunks exists. Used to decide
 * between the FTS path and the LIKE fallback. Cached per-process after the
 * first successful probe so we don't round-trip to SQLite on every search.
 */
let chunksFtsAvailable: boolean | null = null;
let nodesFtsAvailable: boolean | null = null;

async function ftsTableExists(tableName: string): Promise<boolean> {
    // sqlite_master holds schema for both normal and virtual tables.
    const rows = await db.execute(
        sql`SELECT name FROM sqlite_master WHERE type='table' AND name=${tableName}`,
    );
    return (rows.rows ?? []).length > 0;
}

async function chunksFtsReady(): Promise<boolean> {
    if (!IS_SQLITE) return false; // FTS5 is SQLite-only; Postgres uses tsvector.
    if (chunksFtsAvailable !== null) return chunksFtsAvailable;
    try {
        chunksFtsAvailable = await ftsTableExists("chunks_fts");
    } catch {
        chunksFtsAvailable = false;
    }
    return chunksFtsAvailable;
}

async function nodesFtsReady(): Promise<boolean> {
    if (!IS_SQLITE) return false;
    if (nodesFtsAvailable !== null) return nodesFtsAvailable;
    try {
        nodesFtsAvailable = await ftsTableExists("nodes_fts");
    } catch {
        nodesFtsAvailable = false;
    }
    return nodesFtsAvailable;
}

/**
 * Reset the cached FTS-availability flags. Called by the schema-migration
 * endpoint after it (re)creates the FTS5 tables so subsequent searches pick
 * up the new infrastructure without a process restart.
 */
export function resetFtsAvailabilityCache(): void {
    chunksFtsAvailable = null;
    nodesFtsAvailable = null;
}

/**
 * Keep the chunks_fts FTS5 table in sync after a chunk insert. The FTS row
 * stores the pre-normalized search_text plus UNINDEXED filter columns so a
 * single MATCH query can both rank and filter. Wrapped in try/catch: if the
 * FTS table is missing or the write fails, search silently falls back to
 * LIKE — indexing must never break a save.
 */
async function syncChunkFtsInsert(row: {
    chunkId: string;
    searchText: string;
    countryId: string;
    gradeId: string;
    subjectId: string;
    sectionType: string;
    bookId: string;
}): Promise<void> {
    if (!IS_SQLITE) return;
    try {
        await db.execute(
            sql`INSERT INTO chunks_fts (chunk_id, search_text, country_id, grade_id, subject_id, section_type, book_id)
          VALUES (${row.chunkId}, ${row.searchText}, ${row.countryId}, ${row.gradeId}, ${row.subjectId}, ${row.sectionType}, ${row.bookId})
          ON CONFLICT(chunk_id) DO UPDATE SET search_text = excluded.search_text,
            country_id = excluded.country_id, grade_id = excluded.grade_id,
            subject_id = excluded.subject_id, section_type = excluded.section_type,
            book_id = excluded.book_id`,
        );
    } catch {
        /* FTS table may not exist yet — search falls back to LIKE */
    }
}

/** Delete a chunk's row from chunks_fts. Best-effort (see syncChunkFtsInsert). */
async function syncChunkFtsDelete(chunkId: string): Promise<void> {
    if (!IS_SQLITE) return;
    try {
        await db.execute(sql`DELETE FROM chunks_fts WHERE chunk_id = ${chunkId}`);
    } catch {
        /* ignore — FTS table may not exist */
    }
}

/** Keep nodes_fts in sync after a node insert/update (best-effort). */
async function syncNodeFtsUpsert(row: { nodeId: string; searchText: string; bookId: string }): Promise<void> {
    if (!IS_SQLITE) return;
    try {
        await db.execute(
            sql`INSERT INTO nodes_fts (node_id, search_text, book_id)
          VALUES (${row.nodeId}, ${row.searchText}, ${row.bookId})
          ON CONFLICT(node_id) DO UPDATE SET search_text = excluded.search_text, book_id = excluded.book_id`,
        );
    } catch {
        /* FTS table may not exist yet — search falls back to LIKE */
    }
}

/**
 * Extract an id + bm25/ts_rank score from a raw FTS query row. SQLite (libsql
 * array mode) returns rows as `[id, score]` arrays; Postgres returns rows as
 * `{ idKey: ..., score: ... }` objects. This helper handles both so the same
 * search code works across dialects.
 */
function extractFtsIdScore(row: unknown, idKey: string): { id: string; score: number } | null {
    if (Array.isArray(row)) {
        if (row[0] == null) return null;
        return { id: String(row[0]), score: Number(row[1] ?? 0) };
    }
    if (row == null || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const id = r[idKey];
    if (id == null) return null;
    return { id: String(id), score: Number(r.score ?? 0) };
}

function toBookDTO(row: typeof books.$inferSelect): BookDTO {
    return {
        id: row.id,
        countryId: row.countryId,
        gradeId: row.gradeId,
        subjectId: row.subjectId,
        title: row.title,
        status: row.status,
        version: row.version,
        embeddingVersion: row.embeddingVersion,
        errorSummary: row.errorSummary,
        reviewerId: row.reviewerId,
        stats: row.stats as BookDTO["stats"],
        findings: (row.findings ?? []) as BookDTO["findings"],
        rawSource: row.rawSource,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

function toNode(row: typeof nodesTable.$inferSelect): ContentNode {
    return {
        id: row.id,
        type: row.type as ContentNode["type"],
        title: row.title,
        content: row.content,
        rawBefore: row.rawBefore,
        pageNumber: row.pageNumber,
        order: row.order,
        parentId: row.parentId,
        path: row.path,
        tags: row.tags ?? [],
        sourceLineStart: row.sourceLineStart,
        sourceLineEnd: row.sourceLineEnd,
        isSplit: row.isSplit,
        splitIndex: row.splitIndex,
        needsReEmbedding: row.needsReEmbedding,
        embeddingVersion: row.embeddingVersion,
        contextualSummary: row.contextualSummary ?? undefined,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        version: row.version,
    } as ContentNode;
}

function toLiteChunk(row: typeof chunksTable.$inferSelect): LiteChunk {
    const { embedding: _embedding, ...rest } = row as typeof row & { embedding?: number[] };
    void _embedding;
    return {
        chunkId: rest.chunkId,
        text: rest.text,
        fullText: rest.fullText,
        contextualSummary: rest.contextualSummary,
        embeddingVersion: rest.embeddingVersion as "v1",
        taskTypeUsed: rest.taskTypeUsed as LiteChunk["taskTypeUsed"],
        countryId: rest.countryId,
        gradeId: rest.gradeId,
        bookId: rest.bookId,
        subjectId: rest.subjectId,
        unitId: rest.unitId,
        lessonId: rest.lessonId,
        sectionType: rest.sectionType as LiteChunk["sectionType"],
        pageNumber: rest.pageNumber,
        sourceNodeId: rest.sourceNodeId,
        keywords: rest.keywords ?? [],
        tokenCount: rest.tokenCount,
        contentHash: rest.contentHash,
        createdAt: rest.createdAt.toISOString(),
        version: rest.version,
        hasEmbedding: !!row.embedding && row.embedding.length === 1536,
    };
}

export class PostgresRepository implements StorageRepository {
    backend() {
        return IS_SQLITE ? ("sqlite" as const) : ("postgres" as const);
    }

    async saveProcessingResult(input: SaveInput): Promise<void> {
        const { book, nodes, chunks, stages, findings } = input;
        await db.transaction(async (tx) => {
            // upsert book
            await tx
                .insert(books)
                .values({
                    id: book.id,
                    countryId: book.countryId,
                    gradeId: book.gradeId,
                    subjectId: book.subjectId,
                    title: book.title,
                    status: book.status,
                    version: book.version,
                    embeddingVersion: book.embeddingVersion,
                    errorSummary: book.errorSummary,
                    reviewerId: book.reviewerId,
                    stats: book.stats as unknown as Record<string, number | string>,
                    findings: findings as unknown as Array<Record<string, unknown>>,
                    rawSource: book.rawSource,
                })
                .onConflictDoUpdate({
                    target: books.id,
                    set: {
                        status: book.status,
                        version: book.version,
                        stats: book.stats as unknown as Record<string, number | string>,
                        findings: findings as unknown as Array<Record<string, unknown>>,
                        errorSummary: book.errorSummary,
                        updatedAt: new Date(),
                    },
                });

            // Published versions are RETAINED for the 30-day inactive-window so students
            // on older app builds keep working. Superseded DRAFT (unpublished) versions
            // are purged — only the latest draft + published versions survive.
            const publishedRows = await tx
                .select({ v: bookVersions.version })
                .from(bookVersions)
                .where(eq(bookVersions.bookId, book.id));
            const published = publishedRows.map((r) => r.v);
            const keepDraftClause = published.length
                ? not(inArray(nodesTable.version, published))
                : sql`true`;

            await tx
                .delete(nodesTable)
                .where(and(eq(nodesTable.bookId, book.id), eq(nodesTable.version, book.version)));
            await tx
                .delete(chunksTable)
                .where(and(eq(chunksTable.bookId, book.id), eq(chunksTable.version, book.version)));
            await tx
                .delete(nodesTable)
                .where(
                    and(
                        eq(nodesTable.bookId, book.id),
                        lt(nodesTable.version, book.version),
                        keepDraftClause,
                    ),
                );
            await tx
                .delete(chunksTable)
                .where(
                    and(
                        eq(chunksTable.bookId, book.id),
                        lt(chunksTable.version, book.version),
                        published.length ? not(inArray(chunksTable.version, published)) : sql`true`,
                    ),
                );
            // stage results represent the latest run only
            await tx.delete(stageTable).where(eq(stageTable.bookId, book.id));

            if (nodes.length) {
                await tx.insert(nodesTable).values(
                    nodes.map((n) => ({
                        id: n.id,
                        bookId: book.id,
                        version: n.version,
                        type: n.type,
                        title: n.title,
                        content: n.content,
                        rawBefore: n.rawBefore,
                        pageNumber: n.pageNumber,
                        order: n.order,
                        parentId: n.parentId,
                        path: n.path,
                        tags: n.tags,
                        sourceLineStart: n.sourceLineStart,
                        sourceLineEnd: n.sourceLineEnd,
                        isSplit: n.isSplit,
                        splitIndex: n.splitIndex,
                        needsReEmbedding: n.needsReEmbedding,
                        embeddingVersion: n.embeddingVersion,
                        contextualSummary: (n as ContentNode & { contextualSummary?: string }).contextualSummary ?? null,
                        searchText: buildNodeSearchText(n.title, n.content),
                    })),
                );
            }
            if (chunks.length) {
                await tx.insert(chunksTable).values(
                    chunks.map((c) => ({
                        chunkId: c.chunkId,
                        bookId: book.id,
                        version: c.version,
                        text: c.text,
                        fullText: c.fullText,
                        contextualSummary: c.contextualSummary,
                        embedding: c.embedding,
                        embeddingVersion: c.embeddingVersion,
                        taskTypeUsed: c.taskTypeUsed,
                        countryId: c.countryId,
                        gradeId: c.gradeId,
                        subjectId: c.subjectId,
                        unitId: c.unitId,
                        lessonId: c.lessonId,
                        sectionType: c.sectionType,
                        pageNumber: c.pageNumber,
                        sourceNodeId: c.sourceNodeId,
                        keywords: c.keywords,
                        tokenCount: c.tokenCount,
                        contentHash: c.contentHash,
                        needsReEmbedding: false,
                        searchText: buildChunkSearchText(c.text, c.contextualSummary, c.keywords),
                    })),
                );
            }
            if (stages.length) {
                await tx.insert(stageTable).values(
                    stages.map((s) => ({
                        bookId: book.id,
                        stage: s.stage,
                        status: s.status,
                        itemsProcessed: s.itemsProcessed,
                        durationMs: s.durationMs,
                        message: s.message ?? null,
                        warnings: s.warnings,
                        errors: s.errors,
                    })),
                );
            }
            if (input.setActive) {
                // Version ID format: `${bookId}#v${version}` — the single canonical
                // format generated here and matched by setActiveVersion() below.
                await tx
                    .insert(bookVersions)
                    .values({
                        versionId: `${book.id}#v${book.version}`,
                        bookId: book.id,
                        version: book.version,
                        isActive: true,
                        approvedBy: book.reviewerId,
                        chunkCount: chunks.length,
                        nodeCount: nodes.length,
                        embeddingVersion: book.embeddingVersion,
                    })
                    .onConflictDoUpdate({
                        target: bookVersions.versionId,
                        set: { isActive: true, approvedBy: book.reviewerId },
                    });
            }
        });

        // Phase 2: mirror the freshly-written rows into the SQLite FTS5 virtual
        // tables (best-effort, outside the tx so a missing FTS table never rolls
        // back the save). Postgres uses a GIN index on the search_text column
        // directly, so no separate sync is needed there.
        if (IS_SQLITE) {
            for (const n of nodes) {
                await syncNodeFtsUpsert({
                    nodeId: n.id,
                    searchText: buildNodeSearchText(n.title, n.content),
                    bookId: book.id,
                });
            }
            for (const c of chunks) {
                await syncChunkFtsInsert({
                    chunkId: c.chunkId,
                    searchText: buildChunkSearchText(c.text, c.contextualSummary, c.keywords),
                    countryId: c.countryId,
                    gradeId: c.gradeId,
                    subjectId: c.subjectId,
                    sectionType: c.sectionType,
                    bookId: book.id,
                });
            }
        }
    }

    async getBook(id: string): Promise<BookDTO | null> {
        const rows = await db.select().from(books).where(eq(books.id, id)).limit(1);
        return rows[0] ? toBookDTO(rows[0]) : null;
    }

    /**
     * Phase 4: batched book lookup. Single SQL query via `inArray`, which
     * Drizzle compiles to a `WHERE id IN (...)` (SQLite) or `WHERE id = ANY(...)`
     * (Postgres). Returns a Map keyed by book id for O(1) consumer lookups.
     * Empty / duplicate ids are normalized away before the query.
     */
    async getBooksByIds(ids: string[]): Promise<Map<string, BookSummary>> {
        const uniq = Array.from(new Set(ids.filter((x) => typeof x === "string" && x.length > 0)));
        const out = new Map<string, BookSummary>();
        if (uniq.length === 0) return out;
        const rows = await db
            .select({ id: books.id, title: books.title })
            .from(books)
            .where(inArray(books.id, uniq));
        for (const r of rows) out.set(r.id, { id: r.id, title: r.title });
        return out;
    }

    async listBooks(): Promise<BookDTO[]> {
        const rows = await db.select().from(books).orderBy(books.createdAt);
        return rows.map(toBookDTO);
    }

    async listStageResults(bookId: string): Promise<StageResult[]> {
        const rows = await db.select().from(stageTable).where(eq(stageTable.bookId, bookId));
        return rows.map((r) => ({
            stage: r.stage as StageResult["stage"],
            status: r.status as StageResult["status"],
            itemsProcessed: r.itemsProcessed,
            durationMs: r.durationMs,
            message: r.message ?? undefined,
            warnings: r.warnings ?? [],
            errors: r.errors ?? [],
        }));
    }

    /** Latest stored version for a book (source of truth for what the review shows). */
    private async latestVersion(bookId: string): Promise<number | null> {
        const r = await db
            .select({ v: sql<number>`max(${nodesTable.version})` })
            .from(nodesTable)
            .where(eq(nodesTable.bookId, bookId));
        const v = r[0]?.v;
        return typeof v === "number" ? v : null;
    }

    async listNodes(bookId: string): Promise<ContentNode[]> {
        const v = await this.latestVersion(bookId);
        if (v == null) return [];
        const rows = await db
            .select()
            .from(nodesTable)
            .where(and(eq(nodesTable.bookId, bookId), eq(nodesTable.version, v)))
            .orderBy(nodesTable.order);
        return rows.map(toNode);
    }

    async listChunks(bookId: string): Promise<LiteChunk[]> {
        const v = await this.latestVersion(bookId);
        if (v == null) return [];
        const rows = await db
            .select()
            .from(chunksTable)
            .where(and(eq(chunksTable.bookId, bookId), eq(chunksTable.version, v)));
        return rows.map(toLiteChunk);
    }

    async listVersions(bookId: string) {
        const rows = await db
            .select()
            .from(bookVersions)
            .where(eq(bookVersions.bookId, bookId))
            .orderBy(bookVersions.version);
        return rows.map((r) => ({
            versionId: r.versionId,
            bookId: r.bookId,
            version: r.version,
            isActive: r.isActive,
            approvedBy: r.approvedBy ?? null,
            createdAt: r.createdAt.toISOString(),
            chunkCount: r.chunkCount,
            nodeCount: r.nodeCount,
            embeddingVersion: r.embeddingVersion as "v1",
        }));
    }

    async listAuditLogs(bookId: string): Promise<AuditEntry[]> {
        const rows = await db
            .select()
            .from(auditLogs)
            .where(eq(auditLogs.bookId, bookId))
            .orderBy(auditLogs.createdAt);
        return rows.map((r) => ({
            id: r.id,
            bookId: r.bookId,
            reviewerId: r.reviewerId,
            action: r.action,
            nodeId: r.nodeId,
            diff: r.diff,
            createdAt: r.createdAt.toISOString(),
        }));
    }

    async updateNode(
        bookId: string,
        nodeId: string,
        patch: Partial<ContentNode>,
        reviewerId: string,
    ): Promise<void> {
        const fields: Record<string, unknown> = { updatedAt: new Date() };
        if (patch.title !== undefined) fields.title = patch.title;
        if (patch.content !== undefined) fields.content = patch.content;
        if (patch.type !== undefined) fields.type = patch.type;
        if (patch.order !== undefined) fields.order = patch.order;
        if (patch.pageNumber !== undefined) fields.pageNumber = patch.pageNumber;
        if (patch.needsReEmbedding !== undefined) fields.needsReEmbedding = patch.needsReEmbedding;
        if (patch.parentId !== undefined) fields.parentId = patch.parentId;
        // Phase 2: keep search_text in sync when the searchable fields change.
        if (patch.title !== undefined || patch.content !== undefined) {
            const existing = await db
                .select({ title: nodesTable.title, content: nodesTable.content })
                .from(nodesTable)
                .where(and(eq(nodesTable.id, nodeId), eq(nodesTable.bookId, bookId)))
                .limit(1);
            const cur = existing[0];
            if (cur) {
                const title = patch.title !== undefined ? patch.title : cur.title;
                const content = patch.content !== undefined ? patch.content : cur.content;
                fields.searchText = buildNodeSearchText(title, content);
            }
        }
        await db
            .update(nodesTable)
            .set(fields)
            .where(and(eq(nodesTable.id, nodeId), eq(nodesTable.bookId, bookId)));
        await db.insert(auditLogs).values({
            bookId,
            reviewerId,
            action: "node.update",
            nodeId,
            diff: fields,
        });
        // Phase 2: mirror the update into nodes_fts (best-effort).
        if (IS_SQLITE && typeof fields.searchText === "string") {
            await syncNodeFtsUpsert({ nodeId, searchText: fields.searchText, bookId });
        }
    }

    async listPendingReembedChunks(bookId: string): Promise<LiteChunk[]> {
        const v = await this.latestVersion(bookId);
        if (v == null) return [];
        const rows = await db
            .select()
            .from(chunksTable)
            .where(and(eq(chunksTable.bookId, bookId), eq(chunksTable.version, v)));
        const all = rows.map(toLiteChunk);
        const pendingNodeIds = new Set(
            (
                await db
                    .select({ id: nodesTable.id })
                    .from(nodesTable)
                    .where(
                        and(
                            eq(nodesTable.bookId, bookId),
                            eq(nodesTable.version, v),
                            eq(nodesTable.needsReEmbedding, true),
                        ),
                    )
            ).map((r) => r.id),
        );
        return all.filter((c) => pendingNodeIds.has(c.sourceNodeId));
    }

    async updateChunkEmbedding(chunkId: string, embedding: number[], version: string): Promise<void> {
        await db
            .update(chunksTable)
            .set({ embedding, embeddingVersion: version, needsReEmbedding: false })
            .where(eq(chunksTable.chunkId, chunkId));
    }

    async deleteChunks(bookId: string, chunkIds: string[]): Promise<void> {
        if (!chunkIds.length) return;
        await db
            .delete(chunksTable)
            .where(and(eq(chunksTable.bookId, bookId), inArray(chunksTable.chunkId, chunkIds)));
        // Phase 2: remove the deleted chunks from the FTS5 index (best-effort).
        if (IS_SQLITE) {
            for (const id of chunkIds) await syncChunkFtsDelete(id);
        }
    }

    async updateBookStatus(
        bookId: string,
        patch: { findings?: ValidationFinding[]; status?: string; errorSummary?: string | null },
    ): Promise<void> {
        const fields: Record<string, unknown> = { updatedAt: new Date() };
        if (patch.findings !== undefined)
            fields.findings = patch.findings as unknown as Array<Record<string, unknown>>;
        if (patch.status !== undefined) fields.status = patch.status;
        if (patch.errorSummary !== undefined) fields.errorSummary = patch.errorSummary;
        await db.update(books).set(fields).where(eq(books.id, bookId));
    }

    async setActiveVersion(bookId: string, versionId: string, reviewerId: string): Promise<void> {
        // versionId format: "<bookId>#v<version>". Upsert the active version row
        // (uploads don't create one; publishing is what activates a version).
        const versionNum = Number(versionId.split("#v")[1] ?? "0") || 0;
        const nodeCount =
            Number(
                (
                    await db
                        .select({ c: sql<number>`count(*)` })
                        .from(nodesTable)
                        .where(and(eq(nodesTable.bookId, bookId), eq(nodesTable.version, versionNum)))
                )[0]?.c ?? 0,
            );
        const chunkCount =
            Number(
                (
                    await db
                        .select({ c: sql<number>`count(*)` })
                        .from(chunksTable)
                        .where(and(eq(chunksTable.bookId, bookId), eq(chunksTable.version, versionNum)))
                )[0]?.c ?? 0,
            );
        await db.transaction(async (tx) => {
            await tx.update(bookVersions).set({ isActive: false }).where(eq(bookVersions.bookId, bookId));
            await tx
                .insert(bookVersions)
                .values({
                    versionId,
                    bookId,
                    version: versionNum,
                    isActive: true,
                    approvedBy: reviewerId,
                    chunkCount,
                    nodeCount,
                    embeddingVersion: "v1",
                })
                .onConflictDoUpdate({
                    target: bookVersions.versionId,
                    set: { isActive: true, approvedBy: reviewerId, chunkCount, nodeCount },
                });
        });
    }

    async appendAudit(
        entry: Omit<AuditEntry, "id" | "createdAt" | "nodeId"> & { nodeId?: string | null },
    ): Promise<void> {
        await db.insert(auditLogs).values({
            bookId: entry.bookId,
            reviewerId: entry.reviewerId,
            action: entry.action,
            nodeId: entry.nodeId ?? null,
            diff: entry.diff,
        });
    }

    async driftScan(): Promise<DriftRow[]> {
        const rows = await db.select().from(chunksTable);
        const out: DriftRow[] = [];
        for (const c of rows) {
            if (!c.embedding || c.embedding.length === 0) {
                out.push({ bookId: c.bookId, chunkId: c.chunkId, reason: "missing embedding", level: "error" });
            } else if (c.embedding.length !== 1536) {
                out.push({ bookId: c.bookId, chunkId: c.chunkId, reason: `dim ${c.embedding.length}`, level: "error" });
            } else if (c.embeddingVersion !== "v1") {
                out.push({
                    bookId: c.bookId,
                    chunkId: c.chunkId,
                    reason: `embeddingVersion=${c.embeddingVersion}`,
                    level: "warning",
                });
            }
        }
        return out;
    }

    /* ------------------------------ Search ------------------------------ */
    async searchKeyword(query: string, filters: SearchFilters, limit = 40): Promise<SearchHit[]> {
        // Phase 2: prefer real full-text search (FTS5 on SQLite, tsvector+GIN on
        // Postgres) for BM25/ts_rank ranking + index-backed matching. Falls back
        // to the legacy LIKE scan if the FTS infrastructure is unavailable (older
        // deployments, or a query that yields no usable tokens).
        const ftsHits = await this.searchKeywordFts(query, filters, limit).catch(() => []);
        if (ftsHits.length > 0) return ftsHits;
        return this.searchKeywordLike(query, filters, limit);
    }

    /**
     * FTS-backed keyword search. On SQLite this queries the chunks_fts FTS5
     * virtual table with the MATCH operator + bm25() ranking; on Postgres it
     * uses to_tsvector('simple', search_text) @@ to_tsquery('simple', ...) +
     * ts_rank(). The UNINDEXED filter columns (country/grade/subject/section/
     * book) are applied in the same FTS5 query; on Postgres they filter the
     * chunks table directly. Returns [] (not an error) when FTS is unavailable
     * or the query yields no usable tokens — the caller falls back to LIKE.
     */
    private async searchKeywordFts(
        query: string,
        filters: SearchFilters,
        limit: number,
    ): Promise<SearchHit[]> {
        if (IS_SQLITE) {
            if (!(await chunksFtsReady())) return [];
            const ftsQuery = buildFts5Query(query);
            if (!ftsQuery) return [];
            // FTS5 MATCH applies to the tokenized (non-UNINDEXED) columns only.
            // The UNINDEXED filter columns (country/grade/subject/section/book) are
            // applied as ordinary WHERE equality predicates in the same statement —
            // FTS5 supports this on the virtual table directly, so a single scan
            // both ranks (bm25) and filters. Parameters are bound (not interpolated)
            // to stay safe even though these are admin-controlled slugs.
            const filterClauses: SQL[] = [];
            if (filters.countryId) filterClauses.push(sql`country_id = ${filters.countryId}`);
            if (filters.gradeId) filterClauses.push(sql`grade_id = ${filters.gradeId}`);
            if (filters.subjectId) filterClauses.push(sql`subject_id = ${filters.subjectId}`);
            if (filters.sectionType) filterClauses.push(sql`section_type = ${filters.sectionType}`);
            if (filters.bookId) filterClauses.push(sql`book_id = ${filters.bookId}`);
            const whereClause =
                filterClauses.length > 0
                    ? sql` AND ${sql.join(filterClauses, sql` AND `)}`
                    : sql``;
            // bm25() returns a NEGATIVE number (lower = better), so we negate it to
            // get a positive score (higher = better) consistent with the LIKE path.
            const rows = await db.execute(
                sql`SELECT chunk_id, bm25(chunks_fts) AS score FROM chunks_fts
            WHERE chunks_fts MATCH ${ftsQuery}${whereClause}
            ORDER BY score ASC LIMIT ${limit}`,
            );
            const idScores = (rows.rows ?? [])
                .map((r) => extractFtsIdScore(r, "chunk_id"))
                .filter((x): x is { id: string; score: number } => !!x);
            if (idScores.length === 0) return [];
            const ids = idScores.map((x) => x.id);
            const scoreMap = new Map(idScores.map((x) => [x.id, -x.score]));
            const chunkRows = await db
                .select()
                .from(chunksTable)
                .where(inArray(chunksTable.chunkId, ids));
            return chunkRows.map((r) => ({
                chunkId: r.chunkId,
                bookId: r.bookId,
                text: r.text,
                contextualSummary: r.contextualSummary,
                keywords: r.keywords ?? [],
                sectionType: r.sectionType,
                pageNumber: r.pageNumber,
                countryId: r.countryId,
                gradeId: r.gradeId,
                subjectId: r.subjectId,
                score: scoreMap.get(r.chunkId) ?? 0,
            }));
        }

        // ---- Postgres: tsvector @@ tsquery + ts_rank ----
        const tsQuery = buildTsQuery(query);
        if (!tsQuery) return [];
        const conds = [
            sql`to_tsvector('simple', ${chunksTable.searchText}) @@ to_tsquery('simple', ${tsQuery})`,
        ];
        if (filters.countryId) conds.push(eq(chunksTable.countryId, filters.countryId));
        if (filters.gradeId) conds.push(eq(chunksTable.gradeId, filters.gradeId));
        if (filters.subjectId) conds.push(eq(chunksTable.subjectId, filters.subjectId));
        if (filters.sectionType) conds.push(eq(chunksTable.sectionType, filters.sectionType));
        if (filters.bookId) conds.push(eq(chunksTable.bookId, filters.bookId));
        const rows = await db
            .select({
                chunkId: chunksTable.chunkId,
                bookId: chunksTable.bookId,
                text: chunksTable.text,
                contextualSummary: chunksTable.contextualSummary,
                keywords: chunksTable.keywords,
                sectionType: chunksTable.sectionType,
                pageNumber: chunksTable.pageNumber,
                countryId: chunksTable.countryId,
                gradeId: chunksTable.gradeId,
                subjectId: chunksTable.subjectId,
                score: sql<number>`ts_rank(to_tsvector('simple', ${chunksTable.searchText}), to_tsquery('simple', ${tsQuery}))`,
            })
            .from(chunksTable)
            .where(and(...conds))
            .orderBy(desc(sql`ts_rank(to_tsvector('simple', ${chunksTable.searchText}), to_tsquery('simple', ${tsQuery}))`))
            .limit(limit);
        return rows.map((r) => ({
            chunkId: r.chunkId,
            bookId: r.bookId,
            text: r.text,
            contextualSummary: r.contextualSummary,
            keywords: r.keywords ?? [],
            sectionType: r.sectionType,
            pageNumber: r.pageNumber,
            countryId: r.countryId,
            gradeId: r.gradeId,
            subjectId: r.subjectId,
            score: Number(r.score ?? 0),
        }));
    }

    /**
     * Legacy LIKE-based keyword search — the pre-Phase-2 path. Kept as the
     * fallback for deployments without FTS infrastructure and for queries that
     * produce no usable FTS tokens. Uses normalizeForSearch() on the query so
     * Arabic diacritics/letter variants still match under LIKE.
     */
    private async searchKeywordLike(
        query: string,
        filters: SearchFilters,
        limit: number,
    ): Promise<SearchHit[]> {
        const normalized = normalizeForSearch(query);
        const pattern = `%${normalized}%`;
        const conds = [
            sql`(lower(${chunksTable.text}) like lower(${pattern}) or lower(${chunksTable.contextualSummary}) like lower(${pattern}) or lower(CAST(${chunksTable.keywords} AS TEXT)) like lower(${pattern}))`,
        ];
        if (filters.countryId) conds.push(eq(chunksTable.countryId, filters.countryId));
        if (filters.gradeId) conds.push(eq(chunksTable.gradeId, filters.gradeId));
        if (filters.subjectId) conds.push(eq(chunksTable.subjectId, filters.subjectId));
        if (filters.sectionType) conds.push(eq(chunksTable.sectionType, filters.sectionType));
        if (filters.bookId) conds.push(eq(chunksTable.bookId, filters.bookId));

        const rows = await db
            .select()
            .from(chunksTable)
            .where(and(...conds))
            .limit(limit);

        return rows.map((r) => ({
            chunkId: r.chunkId,
            bookId: r.bookId,
            text: r.text,
            contextualSummary: r.contextualSummary,
            keywords: r.keywords ?? [],
            sectionType: r.sectionType,
            pageNumber: r.pageNumber,
            countryId: r.countryId,
            gradeId: r.gradeId,
            subjectId: r.subjectId,
            score: keywordScore(query, r.text + " " + r.contextualSummary + " " + (r.keywords ?? []).join(" ")),
        }));
    }

    async searchNodes(query: string, filters: SearchFilters, limit = 20): Promise<NodeSearchHit[]> {
        // Phase 2: FTS-first with LIKE fallback (same shape as searchKeyword).
        const ftsHits = await this.searchNodesFts(query, filters, limit).catch(() => []);
        if (ftsHits.length > 0) return ftsHits;
        return this.searchNodesLike(query, filters, limit);
    }

    /** FTS-backed node search (FTS5 on SQLite, tsvector+GIN on Postgres). */
    private async searchNodesFts(
        query: string,
        filters: SearchFilters,
        limit: number,
    ): Promise<NodeSearchHit[]> {
        if (IS_SQLITE) {
            if (!(await nodesFtsReady())) return [];
            const ftsQuery = buildFts5Query(query);
            if (!ftsQuery) return [];
            // book_id is an UNINDEXED column — filter it via a WHERE equality
            // predicate, not inside MATCH (same pattern as searchKeywordFts).
            const bookClause = filters.bookId
                ? sql` AND book_id = ${filters.bookId}`
                : sql``;
            const rows = await db.execute(
                sql`SELECT node_id, bm25(nodes_fts) AS score FROM nodes_fts
            WHERE nodes_fts MATCH ${ftsQuery}${bookClause}
            ORDER BY score ASC LIMIT ${limit}`,
            );
            const idScores = (rows.rows ?? [])
                .map((r) => extractFtsIdScore(r, "node_id"))
                .filter((x): x is { id: string; score: number } => !!x);
            if (idScores.length === 0) return [];
            const ids = idScores.map((x) => x.id);
            const scoreMap = new Map(idScores.map((x) => [x.id, -x.score]));
            // Node path filters (country/grade) are applied after the FTS hit, since
            // nodes_fts only mirrors book_id (path is structural, not searchable).
            const nodeRows = await db
                .select()
                .from(nodesTable)
                .where(inArray(nodesTable.id, ids));
            const filtered = nodeRows.filter((r) => {
                if (filters.countryId && !r.path.startsWith(`${filters.countryId}/`)) return false;
                if (filters.gradeId && filters.countryId && !r.path.startsWith(`${filters.countryId}/${filters.gradeId}/`)) return false;
                return true;
            });
            return filtered.map((r) => ({
                nodeId: r.id,
                bookId: r.bookId,
                title: r.title,
                content: r.content,
                type: r.type,
                path: r.path,
                pageNumber: r.pageNumber,
                score: scoreMap.get(r.id) ?? 0,
            }));
        }

        // ---- Postgres: tsvector @@ tsquery + ts_rank ----
        const tsQuery = buildTsQuery(query);
        if (!tsQuery) return [];
        const conds = [
            sql`to_tsvector('simple', ${nodesTable.searchText}) @@ to_tsquery('simple', ${tsQuery})`,
        ];
        if (filters.countryId) conds.push(like(nodesTable.path, `${filters.countryId}/%`));
        if (filters.gradeId && filters.countryId)
            conds.push(like(nodesTable.path, `${filters.countryId}/${filters.gradeId}/%`));
        if (filters.bookId) conds.push(eq(nodesTable.bookId, filters.bookId));
        const rows = await db
            .select({
                id: nodesTable.id,
                bookId: nodesTable.bookId,
                title: nodesTable.title,
                content: nodesTable.content,
                type: nodesTable.type,
                path: nodesTable.path,
                pageNumber: nodesTable.pageNumber,
                score: sql<number>`ts_rank(to_tsvector('simple', ${nodesTable.searchText}), to_tsquery('simple', ${tsQuery}))`,
            })
            .from(nodesTable)
            .where(and(...conds))
            .orderBy(desc(sql`ts_rank(to_tsvector('simple', ${nodesTable.searchText}), to_tsquery('simple', ${tsQuery}))`))
            .limit(limit);
        return rows.map((r) => ({
            nodeId: r.id,
            bookId: r.bookId,
            title: r.title,
            content: r.content,
            type: r.type,
            path: r.path,
            pageNumber: r.pageNumber,
            score: Number(r.score ?? 0),
        }));
    }

    /** Legacy LIKE-based node search — the pre-Phase-2 fallback path. */
    private async searchNodesLike(
        query: string,
        filters: SearchFilters,
        limit: number,
    ): Promise<NodeSearchHit[]> {
        const normalized = normalizeForSearch(query);
        const pattern = `%${normalized}%`;
        const conds = [
            sql`(lower(${nodesTable.title}) like lower(${pattern}) or lower(${nodesTable.content}) like lower(${pattern}))`,
        ];
        if (filters.countryId) conds.push(like(nodesTable.path, `${filters.countryId}/%`));
        if (filters.gradeId && filters.countryId)
            conds.push(like(nodesTable.path, `${filters.countryId}/${filters.gradeId}/%`));
        if (filters.bookId) conds.push(eq(nodesTable.bookId, filters.bookId));

        const rows = await db
            .select()
            .from(nodesTable)
            .where(and(...conds))
            .limit(limit);
        return rows.map((r) => ({
            nodeId: r.id,
            bookId: r.bookId,
            title: r.title,
            content: r.content,
            type: r.type,
            path: r.path,
            pageNumber: r.pageNumber,
            score: keywordScore(query, r.title + " " + r.content),
        }));
    }

    async semanticSearch(
        queryEmbedding: number[],
        filters: SearchFilters,
        limit = 20,
    ): Promise<SearchHit[]> {
        return (await this.semanticSearchWithStats(queryEmbedding, filters, limit)).hits;
    }

    /**
     * Internal: do the actual semantic search, but ALSO return stats for the
     * debug/verbose flag. Phase 3 pulls up to SEMANTIC_CANDIDATE_LIMIT
     * candidates after applying country/grade/subject/section/book filters at
     * the SQL level (so we only pay the in-memory cosine cost over the
     * pre-filtered subset), L2-normalizes the loaded vectors, and converts the
     * raw dot product into a similarity in [0, 1] so it can be meaningfully
     * fused with BM25-style keyword scores via RRF.
     */
    async semanticSearchWithStats(
        queryEmbedding: number[],
        filters: SearchFilters,
        limit: number,
    ): Promise<{ hits: SearchHit[]; stats: SemanticSearchStats }> {
        // SQL-level pre-filtering: apply all metadata filters BEFORE loading
        // embeddings, so the in-memory cosine scan only iterates rows that match
        // the user-selected country/grade/subject/section/book.
        const conds = [isNotNull(chunksTable.embedding)];
        if (filters.countryId) conds.push(eq(chunksTable.countryId, filters.countryId));
        if (filters.gradeId) conds.push(eq(chunksTable.gradeId, filters.gradeId));
        if (filters.subjectId) conds.push(eq(chunksTable.subjectId, filters.subjectId));
        if (filters.sectionType) conds.push(eq(chunksTable.sectionType, filters.sectionType));
        if (filters.bookId) conds.push(eq(chunksTable.bookId, filters.bookId));

        // Increased from 2000 to 5000 for Phase 3: RRF fusion benefits from a
        // bigger candidate pool. Filters above keep this bounded in practice.
        const rows = await db
            .select()
            .from(chunksTable)
            .where(and(...conds))
            .limit(SEMANTIC_CANDIDATE_LIMIT);

        const totalAfterFilter = rows.length;

        // Defensive L2 normalization of the query vector.
        const normalizedQuery = l2Normalize(queryEmbedding);
        if (!normalizedQuery) {
            return {
                hits: [],
                stats: {
                    totalCandidatesFetched: totalAfterFilter,
                    totalAfterFilter,
                    totalWithEmbeddings: 0,
                    emptyOrShortEmbeddings: 0,
                    backend: "in_memory",
                },
            };
        }

        let totalWithEmbeddings = 0;
        let emptyOrShortEmbeddings = 0;
        const scored: Array<{ hit: SearchHit; sim: number }> = [];
        for (const r of rows) {
            const rawEmb = r.embedding;
            if (!Array.isArray(rawEmb) || rawEmb.length !== EMBEDDING_DIMENSIONS) {
                emptyOrShortEmbeddings++;
                continue;
            }
            totalWithEmbeddings++;
            // Defensive: re-normalize the stored vector too. gemini-embedding-2
            // vectors are already L2-normalized, so this is a no-op in the common
            // case, but it makes the math robust against any legacy rows.
            const emb = l2Normalize(rawEmb) ?? rawEmb;
            let dot = 0;
            for (let i = 0; i < emb.length; i++) dot += emb[i] * normalizedQuery[i];
            // Map dot product to similarity in [0, 1]. For L2-normalized vectors
            // dot is in [-1, 1]; clamp negative cosine to 0 so the score stays
            // non-negative and is comparable to keyword BM25-style scores.
            const sim = Math.max(0, dot);
            scored.push({
                hit: {
                    chunkId: r.chunkId,
                    bookId: r.bookId,
                    text: r.text,
                    contextualSummary: r.contextualSummary,
                    keywords: r.keywords ?? [],
                    sectionType: r.sectionType,
                    pageNumber: r.pageNumber,
                    countryId: r.countryId,
                    gradeId: r.gradeId,
                    subjectId: r.subjectId,
                    score: sim,
                } satisfies SearchHit,
                sim,
            });
        }
        scored.sort((a, b) => b.sim - a.sim);
        return {
            hits: scored.slice(0, limit).map((s) => s.hit),
            stats: {
                totalCandidatesFetched: totalAfterFilter,
                totalAfterFilter,
                totalWithEmbeddings,
                emptyOrShortEmbeddings,
                backend: "in_memory",
            },
        };
    }

    async deleteBook(id: string): Promise<void> {
        await db.transaction(async (tx) => {
            await tx.delete(nodesTable).where(eq(nodesTable.bookId, id));
            await tx.delete(chunksTable).where(eq(chunksTable.bookId, id));
            await tx.delete(stageTable).where(eq(stageTable.bookId, id));
            await tx.delete(bookVersions).where(eq(bookVersions.bookId, id));
            await tx.delete(auditLogs).where(eq(auditLogs.bookId, id));
            await tx.delete(books).where(eq(books.id, id));
        });
    }

    /**
     * 30-day retention (Section 6). Deletes nodes/chunks of INACTIVE versions
     * whose publish time is older than the retention window, then removes the
     * version row. Active and recent-inactive versions are preserved so students
     * on older app builds keep working.
     */
    async runRetentionCleanup(retentionDays = 30): Promise<{ removedVersions: number; removedChunks: number }> {
        const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
        // SQLite stores timestamps as unix-seconds integers; Postgres as timestamps.
        const cutoffVal: number | Date = IS_SQLITE ? Math.floor(cutoff.getTime() / 1000) : cutoff;
        const stale = await db
            .select()
            .from(bookVersions)
            .where(and(eq(bookVersions.isActive, false), sql`${bookVersions.createdAt} < ${cutoffVal}`));
        let removedChunks = 0;
        for (const ver of stale) {
            const delChunks = await db
                .delete(chunksTable)
                .where(
                    and(eq(chunksTable.bookId, ver.bookId), eq(chunksTable.version, ver.version)),
                )
                .returning({ id: chunksTable.chunkId });
            removedChunks += delChunks.length;
            await db
                .delete(nodesTable)
                .where(and(eq(nodesTable.bookId, ver.bookId), eq(nodesTable.version, ver.version)));
            await db.delete(bookVersions).where(eq(bookVersions.versionId, ver.versionId));
        }
        return { removedVersions: stale.length, removedChunks };
    }
}

export async function getGlobalStats(): Promise<GlobalStats> {
    const allBooks = await db.select().from(books);
    const allChunks = await db.select({ id: chunksTable.chunkId }).from(chunksTable);
    const allNodes = await db.select({ id: nodesTable.id }).from(nodesTable);
    const byStatus: Record<string, number> = {};
    for (const b of allBooks) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
    return {
        totalBooks: allBooks.length,
        byStatus,
        totalChunks: allChunks.length,
        totalNodes: allNodes.length,
    };
}