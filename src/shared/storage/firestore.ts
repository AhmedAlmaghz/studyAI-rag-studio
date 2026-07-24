import { getFirebaseDb } from "@/shared/ai/firebase";
import { FieldValue } from "firebase-admin/firestore";
import type { ContentNode, RetrievalChunk, StageResult, BookVersion } from "@/shared/util/schemas";
import type {
    BookDTO,
    BookSummary,
    SaveInput,
    StorageRepository,
    LiteChunk,
    AuditEntry,
    DriftRow,
    SearchHit,
    SearchFilters,
    NodeSearchHit,
    SemanticSearchStats,
} from "@/shared/storage/types";
import { withRetry } from "@/shared/util/util";
import { buildChunkSearchText, buildNodeSearchText, normalizeForSearch } from "@/shared/ui/arabic-text";
import { EMBEDDING_DIMENSIONS } from "@/core/config/embedding.config";

/**
 * Retry options tuned for Firestore gRPC calls.
 * Uses shorter base delay and more attempts than the Gemini defaults since
 * Firestore DEADLINE_EXCEEDED errors are usually transient network blips.
 */
const FS_RETRY = { maxAttempts: 4, baseDelayMs: 500, maxDelayMs: 10_000 } as const;

function vectorLength(emb: unknown): number {
    if (!emb) return 0;
    if (typeof emb === "object" && emb && "toArray" in emb) {
        try {
            return (emb as { toArray: () => number[] }).toArray().length;
        } catch {
            return 0;
        }
    }
    if (Array.isArray(emb)) return emb.length;
    return 0;
}

/**
 * Phase 4: how many candidates the in-memory keyword scan pulls per call.
 * Bumped from 2000 to 5000 so a Firestore-only deployment (no native FTS) has
 * a bigger candidate pool to score from. Filters below keep this bounded in
 * practice - a `bookId` filter on a per-book page is the common case.
 */
const KEYWORD_CANDIDATE_LIMIT = 5000;

/**
 * Phase 4: same `keywordScore` shape used by the SQL fallback path:
 * whole-phrase hit (already normalized) is worth 5, then 1 per term occurrence.
 * This keeps the in-memory Firestore path on a comparable scale to the
 * BM25-style score coming out of SQLite/Postgres FTS, so hybrid RRF fusion
 * in search.ts doesn't get confused by a wildly different score distribution.
 */
function keywordScore(normalizedQuery: string, normalizedText: string): number {
    const q = normalizedQuery.trim();
    const t = normalizedText;
    if (!q) return 0;
    let score = 0;
    if (t.includes(q)) score += 5;
    const terms = q.split(/\s+/).filter((w) => w.length > 1);
    for (const term of terms) {
        if (!term) continue;
        const count = t.split(term).length - 1;
        score += count;
    }
    return score;
}

/**
 * Production storage backend: Firebase Admin SDK (server-only). Selected by the
 * factory only when Firebase credentials are present. Writes go through batched
 * writes (atomic per batch of <=450 ops); embeddings are stored as Firestore
 * VectorValue fields indexed by Firestore Vector Search (dimension=1536, COSINE).
 *
 * Collection layout:
 *   books/{bookId}                                   -> book metadata + stats + findings
 *   books/{bookId}/nodes/{nodeId}                    -> structural content tree
 *   books/{bookId}/stages/{stage}                    -> per-stage results
 *   books/{bookId}/audit/{logId}                     -> human-review audit log
 *   bookVersions/{bookId}/versions/{versionId}       -> version bump management
 *   retrievalChunks/{chunkId}                        -> FLAT retrieval collection,
 *        vector field "embedding" (VectorValue, dim=1536) + fullText + metadata
 *        + searchText (Phase 4: pre-normalized haystack for keyword match)
 *
 * The full canonical location (e.g. "sa/g6/math/u1/l2") is stored on each node's
 * `path` field so the country/grade/subject/unit/lesson hierarchy is preserved
 * for downstream Android filtering while reads stay simple.
 *
 * Phase 4: If semantic search degrades to in-memory, create the Vector Search
 * index: gcloud firestore indexes composite create --collection-group=retrievalChunks
 * --query-scope=VECTOR --field-config=field-path=embedding,type=vector,dimension=1536,distance-measure=COSINE
 */

type FS = NonNullable<ReturnType<typeof getFirebaseDb>>;

export class FirestoreRepository implements StorageRepository {
    private db: FS;
    constructor() {
        const d = getFirebaseDb();
        if (!d) throw new Error("Firestore is not configured");
        this.db = d;
    }
    backend() {
        return "firestore" as const;
    }

    private bookRef(id: string) {
        return this.db.doc(`books/${id}`);
    }
    private nodesCol(bookId: string) {
        return this.db.collection(`books/${bookId}/nodes`);
    }
    private stagesCol(bookId: string) {
        return this.db.collection(`books/${bookId}/stages`);
    }
    private auditCol(bookId: string) {
        return this.db.collection(`books/${bookId}/audit`);
    }

    async saveProcessingResult(input: SaveInput): Promise<void> {
        const { book, nodes, chunks, stages, findings } = input;

        // The save is split into ordered PHASES, each committed as one or more
        // atomic WriteBatches (<=450 ops/batch). This fixes DEADLINE_EXCEEDED:
        //   - Splitting keeps every gRPC round-trip short enough to stay well
        //     under Firestore's 60s deadline. Previously up to 450 concurrent
        //     individual set() RPCs were fired in a single Promise.all (the
        //     "batch" object was created but never populated/committed), which
        //     reliably tripped the deadline on books with many vector chunks.
        //   - Each batch is retried via withRetry on transient errors
        //     (DEADLINE_EXCEEDED / UNAVAILABLE), so a network blip no longer
        //     aborts the whole save.
        //   - Every op is an idempotent set(), so retrying a batch that partially
        //     committed before a transient failure is safe.

        // Phase 1 - book metadata + stats + findings
        await this.commitBatched(
            [
                (b) =>
                    b.set(
                        this.bookRef(book.id),
                        {
                            ...book,
                            stats: book.stats,
                            findings,
                            updatedAt: new Date().toISOString(),
                        },
                        { merge: true },
                    ),
            ],
            `book:${book.id}`,
        );

        // Phase 2 - structural content nodes.
        // Phase 4: write the pre-normalized `searchText` (title + content) so
        // searchNodes() can match against it instead of substring-matching the
        // raw text (which collapses Arabic diacritics / letter variants).
        if (nodes.length) {
            await this.commitBatched(
                nodes.map(
                    (n) => (b) =>
                        b.set(this.nodesCol(book.id).doc(n.id), {
                            ...n,
                            bookId: book.id,
                            searchText: buildNodeSearchText(n.title, n.content),
                        }),
                ),
                `nodes:${book.id}`,
            );
        }

        // Phase 3 - retrieval chunks. These are the heavy ops: each carries a
        // 1536-dim vector embedding (~25 KB of JSON). With REST transport the
        // per-request body is capped at 11 MiB, so 450 chunks/batch (~11+ MB)
        // exceeds that limit. We commit chunks in smaller batches of 200
        // (~5 MB) to stay well under the 11 MiB REST payload cap while keeping
        // each round-trip short enough to avoid the deadline.
        // Phase 4: also write `searchText` (text + summary + keywords, normalized)
        // so the in-memory keyword scan can match against the same canonical form
        // the SQL FTS path uses.
        if (chunks.length) {
            await this.commitBatched(
                chunks.map(
                    (c) => (b) =>
                        b.set(this.db.doc(`retrievalChunks/${c.chunkId}`), {
                            ...c,
                            embedding: FieldValue.vector(c.embedding),
                            fullText: c.fullText,
                            bookId: book.id,
                            searchText: buildChunkSearchText(c.text, c.contextualSummary, c.keywords),
                        }),
                ),
                `chunks:${book.id}`,
                FirestoreRepository.CHUNK_BATCH_SIZE,
            );
        }

        // Phase 4 - per-stage results
        if (stages.length) {
            await this.commitBatched(
                stages.map((s) => (b) => b.set(this.stagesCol(book.id).doc(s.stage), s)),
                `stages:${book.id}`,
            );
        }

        // Phase 5 - mark this version active (on publish)
        if (input.setActive) {
            // Version ID format: `${bookId}#v${version}` — the single canonical
            // format generated here and matched by setActiveVersion() below.
            await this.commitBatched(
                [
                    (b) =>
                        b.set(
                            this.db.doc(`bookVersions/${book.id}/versions/${book.id}#v${book.version}`),
                            {
                                versionId: `${book.id}#v${book.version}`,
                                bookId: book.id,
                                version: book.version,
                                isActive: true,
                                approvedBy: book.reviewerId,
                                chunkCount: chunks.length,
                                nodeCount: nodes.length,
                                embeddingVersion: book.embeddingVersion,
                                createdAt: new Date().toISOString(),
                            },
                        ),
                ],
                `version:${book.id}`,
            );
        }
    }

    /**
     * Firestore limits a single WriteBatch to 500 operations; we use 450 for
     * headroom. Commit a list of write operations in atomic batches of
     * `batchSize`, each wrapped in withRetry. The batch is rebuilt on every
     * retry attempt because a WriteBatch can only be committed once.
     *
     * `batchSize` defaults to 450 (the op-count limit). The chunks phase passes
     * a smaller CHUNK_BATCH_SIZE because each chunk carries a 1536-dim vector
     * embedding (~25 KB JSON); 450 of those (~11+ MB) exceed Firestore's 11 MiB
     * REST request payload limit, while 200 (~5 MB) stays safely under it.
     */
    private static readonly BATCH_SIZE = 450;
    private static readonly CHUNK_BATCH_SIZE = 100;
    private async commitBatched(
        ops: Array<(batch: FirebaseFirestore.WriteBatch) => void>,
        label: string,
        batchSize: number = FirestoreRepository.BATCH_SIZE,
    ): Promise<void> {
        for (let i = 0; i < ops.length; i += batchSize) {
            const slice = ops.slice(i, i + batchSize);
            const t0 = Date.now();
            await withRetry(async () => {
                const batch = this.db.batch();
                for (const op of slice) op(batch);
                return batch.commit();
            }, FS_RETRY);
            console.log(
                `[firestore.save] ${label}: committed ${slice.length} ops in ${Date.now() - t0}ms`,
            );
        }
    }

    async getBook(id: string): Promise<BookDTO | null> {
        const snap = await withRetry(() => this.bookRef(id).get(), FS_RETRY);
        if (!snap.exists) return null;
        return snap.data() as BookDTO;
    }

    /**
     * Phase 4: batched book lookup. Used by attachBookTitles in search.ts so a
     * Firestore-only deployment doesn't N+1 round-trip the network for every
     * unique bookId in a result page. Uses Firestore's `getAll` (single network
     * call) and returns a Map keyed by book id for O(1) lookup. Books that
     * don't exist (or where the read fails) are simply absent from the map.
     */
    async getBooksByIds(ids: string[]): Promise<Map<string, BookSummary>> {
        const out = new Map<string, BookSummary>();
        if (!ids.length) return out;
        // Dedupe before the round-trip; Firestore getAll accepts up to 500 docs.
        const uniq = [...new Set(ids)];
        const CHUNK = 500;
        for (let i = 0; i < uniq.length; i += CHUNK) {
            const slice = uniq.slice(i, i + CHUNK);
            try {
                const refs = slice.map((id) => this.bookRef(id));
                const snaps = await withRetry(() => this.db.getAll(...refs), FS_RETRY);
                for (const snap of snaps) {
                    if (!snap.exists) continue;
                    const data = snap.data() as Partial<BookDTO>;
                    const bookId = typeof data.id === "string" ? data.id : snap.id;
                    const title = typeof data.title === "string" ? data.title : bookId;
                    out.set(bookId, { id: bookId, title });
                }
            } catch {
                // Best-effort: on failure, the caller falls back to per-id getBook.
            }
        }
        return out;
    }

    async listBooks(): Promise<BookDTO[]> {
        const snap = await withRetry(
            () => this.db.collection("books").orderBy("createdAt", "desc").get(),
            FS_RETRY,
        );
        return snap.docs.map((d) => d.data() as BookDTO);
    }

    async listStageResults(bookId: string): Promise<StageResult[]> {
        const snap = await withRetry(() => this.stagesCol(bookId).get(), FS_RETRY);
        return snap.docs.map((d) => d.data() as StageResult);
    }

    private async latestVersion(bookId: string): Promise<number | null> {
        const b = await this.getBook(bookId);
        return b?.version ?? null;
    }

    async listNodes(bookId: string): Promise<ContentNode[]> {
        const v = await this.latestVersion(bookId);
        // Read the whole subcollection (no composite index needed) and filter/sort
        // in memory. A book holds at most a few hundred nodes, so this is cheap and
        // avoids requiring a composite (version, order) index in Firestore.
        const snap = await withRetry(() => this.nodesCol(bookId).get(), FS_RETRY);
        let docs = snap.docs;
        if (v != null) docs = docs.filter((d) => d.get("version") === v);
        docs = [...docs].sort((a, b) => Number(a.get("order") ?? 0) - Number(b.get("order") ?? 0));
        return docs.map((d) => d.data() as ContentNode);
    }

    async listChunks(bookId: string): Promise<LiteChunk[]> {
        const v = await this.latestVersion(bookId);
        // Single equality filter on bookId is covered by the auto single-field index;
        // filter by version in memory to avoid a composite (bookId, version) index.
        const snap = await withRetry(
            () => this.db.collection("retrievalChunks").where("bookId", "==", bookId).get(),
            FS_RETRY,
        );
        let docs = snap.docs;
        if (v != null) docs = docs.filter((d) => d.get("version") === v);
        return docs.map((d) => {
            const data = d.data() as RetrievalChunk & { embedding?: unknown };
            const { embedding: _e, ...rest } = data;
            void _e;
            return { ...rest, hasEmbedding: !!data.embedding } as LiteChunk;
        });
    }

    async listVersions(bookId: string) {
        const snap = await withRetry(
            () => this.db.collection(`bookVersions/${bookId}/versions`).orderBy("version").get(),
            FS_RETRY,
        );
        return snap.docs.map((d) => d.data() as BookVersion);
    }

    async listAuditLogs(bookId: string): Promise<AuditEntry[]> {
        const snap = await withRetry(
            () => this.auditCol(bookId).orderBy("createdAt", "desc").get(),
            FS_RETRY,
        );
        return snap.docs.map((d) => d.data() as AuditEntry);
    }

    async updateNode(
        bookId: string,
        nodeId: string,
        patch: Partial<ContentNode>,
        reviewerId: string,
    ): Promise<void> {
        // Phase 4: if title or content changed, recompute the normalized
        // `searchText` field so future keyword matches stay accurate. The
        // existing node's other fields are read so we don't clobber whatever
        // side the caller didn't patch.
        let recomputedSearchText: string | null = null;
        if (patch.title !== undefined || patch.content !== undefined) {
            try {
                const existing = await withRetry(
                    () => this.nodesCol(bookId).doc(nodeId).get(),
                    FS_RETRY,
                );
                const data = existing.exists ? (existing.data() as Partial<ContentNode>) : {};
                const title = patch.title !== undefined ? patch.title : (data.title ?? "");
                const content = patch.content !== undefined ? patch.content : (data.content ?? "");
                recomputedSearchText = buildNodeSearchText(title, content);
            } catch {
                // If we can't read the existing node, recompute from the patch only
                // (may be a partial haystack but at least keeps the field coherent).
                recomputedSearchText = buildNodeSearchText(patch.title ?? "", patch.content ?? "");
            }
        }
        const writeFields: Record<string, unknown> = {
            ...patch,
            updatedAt: new Date().toISOString(),
        };
        if (recomputedSearchText !== null) writeFields.searchText = recomputedSearchText;
        await this.nodesCol(bookId).doc(nodeId).set(writeFields, { merge: true });
        await this.appendAudit({ bookId, reviewerId, action: "node.update", nodeId, diff: patch as Record<string, unknown> });
    }

    async listPendingReembedChunks(bookId: string): Promise<LiteChunk[]> {
        const all = await this.listChunks(bookId);
        // Read all nodes and filter needsReEmbedding in memory (no index needed).
        const nodesSnap = await withRetry(() => this.nodesCol(bookId).get(), FS_RETRY);
        const pending = new Set(nodesSnap.docs.filter((d) => d.get("needsReEmbedding") === true).map((d) => d.id));
        return all.filter((c) => pending.has(c.sourceNodeId));
    }

    async updateChunkEmbedding(chunkId: string, embedding: number[], version: string): Promise<void> {
        await this.db.doc(`retrievalChunks/${chunkId}`).set(
            { embedding: FieldValue.vector(embedding), embeddingVersion: version, needsReEmbedding: false },
            { merge: true },
        );
    }

    async deleteChunks(bookId: string, chunkIds: string[]): Promise<void> {
        if (!chunkIds.length) return;
        const CHUNK = 450; // Firestore WriteBatch max is 500 ops.
        for (let i = 0; i < chunkIds.length; i += CHUNK) {
            const slice = chunkIds.slice(i, i + CHUNK);
            const batch = this.db.batch();
            for (const id of slice) batch.delete(this.db.doc(`retrievalChunks/${id}`));
            await withRetry(() => batch.commit(), FS_RETRY);
        }
    }

    async updateBookStatus(
        bookId: string,
        patch: { findings?: unknown[]; status?: string; errorSummary?: string | null },
    ): Promise<void> {
        const data: Record<string, unknown> = { updatedAt: new Date().toISOString() };
        if (patch.findings !== undefined) data.findings = patch.findings;
        if (patch.status !== undefined) data.status = patch.status;
        if (patch.errorSummary !== undefined) data.errorSummary = patch.errorSummary;
        await this.bookRef(bookId).set(data, { merge: true });
    }

    async setActiveVersion(bookId: string, versionId: string, reviewerId: string): Promise<void> {
        const col = this.db.collection(`bookVersions/${bookId}/versions`);
        const snap = await withRetry(() => col.get(), FS_RETRY);
        const batch = this.db.batch();
        snap.docs.forEach((d) => batch.update(d.ref, { isActive: false }));
        const versionNum = Number(versionId.split("#v")[1] ?? "0") || 0;
        batch.set(
            col.doc(versionId),
            {
                versionId,
                bookId,
                version: versionNum,
                isActive: true,
                approvedBy: reviewerId,
                createdAt: new Date().toISOString(),
            },
            { merge: true },
        );
        await withRetry(() => batch.commit(), FS_RETRY);
    }

    async appendAudit(
        entry: Omit<AuditEntry, "id" | "createdAt" | "nodeId"> & { nodeId?: string | null },
    ): Promise<void> {
        await this.auditCol(entry.bookId).add({
            bookId: entry.bookId,
            reviewerId: entry.reviewerId,
            action: entry.action,
            nodeId: entry.nodeId ?? null,
            diff: entry.diff,
            createdAt: new Date().toISOString(),
        });
    }

    async driftScan(): Promise<DriftRow[]> {
        const snap = await withRetry(
            () => this.db.collection("retrievalChunks").select("embeddingVersion", "embedding", "bookId").get(),
            FS_RETRY,
        );
        const out: DriftRow[] = [];
        snap.docs.forEach((d) => {
            const data = d.data() as { embedding?: unknown; embeddingVersion?: string; bookId?: string };
            const len = vectorLength(data.embedding);
            if (len === 0) out.push({ bookId: data.bookId ?? "?", chunkId: d.id, reason: "missing embedding", level: "error" });
            else if (len !== 1536) out.push({ bookId: data.bookId ?? "?", chunkId: d.id, reason: `dim ${len}`, level: "error" });
            else if (data.embeddingVersion && data.embeddingVersion !== "v1")
                out.push({ bookId: data.bookId ?? "?", chunkId: d.id, reason: `embeddingVersion=${data.embeddingVersion}`, level: "warning" });
        });
        return out;
    }

    /* ------------------------------ Search ------------------------------ */

    /**
     * Phase 4: Firestore pre-filtering helper. Applies the most selective single
     * filter (bookId, when present) at the Firestore `where` level so the
     * candidate scan is bounded. Other filters (country/grade/subject/section)
     * are applied in-memory after the fetch - this keeps the required index
     * count low (single-field auto-index) and avoids the
     * composite-index-not-found errors that bite Firestore at the worst time.
     *
     * When no bookId is supplied we still emit the other equality filters via
     * `where` (each is a single-field auto-index) so the pre-filter is as tight
     * as the available metadata allows.
     */
    private applyFilters(
        q: FirebaseFirestore.Query,
        f: SearchFilters,
        prefix = "",
    ): FirebaseFirestore.Query {
        if (f.bookId) {
            // Most selective; covered by a single-field auto-index.
            q = q.where(prefix + "bookId", "==", f.bookId);
        } else {
            if (f.countryId) q = q.where(prefix + "countryId", "==", f.countryId);
            if (f.gradeId) q = q.where(prefix + "gradeId", "==", f.gradeId);
            if (f.subjectId) q = q.where(prefix + "subjectId", "==", f.subjectId);
            if (f.sectionType) q = q.where(prefix + "sectionType", "==", f.sectionType);
        }
        return q;
    }

    /** In-memory filter pass for fields NOT applied at the Firestore level. */
    private matchesPostFilters(
        data: Record<string, unknown>,
        filters: SearchFilters,
    ): boolean {
        if (filters.bookId && String(data.bookId ?? "") !== filters.bookId) return false;
        if (filters.countryId && String(data.countryId ?? "") !== filters.countryId) return false;
        if (filters.gradeId && String(data.gradeId ?? "") !== filters.gradeId) return false;
        if (filters.subjectId && String(data.subjectId ?? "") !== filters.subjectId) return false;
        if (filters.sectionType && String(data.sectionType ?? "") !== filters.sectionType)
            return false;
        return true;
    }

    async searchKeyword(query: string, filters: SearchFilters, limit = 40): Promise<SearchHit[]> {
        // Phase 4: fetch a larger candidate pool (5000), pre-filter by the most
        // selective field (bookId) at the Firestore level, then do a NORMALIZED
        // substring match against the precomputed `searchText` field. Falls back
        // to building the haystack from the raw text/summary/keywords if the
        // `searchText` field is absent (backward-compat for documents written
        // before Phase 4).
        const baseQ = this.applyFilters(this.db.collection("retrievalChunks"), filters);
        const snap = await withRetry(() => baseQ.limit(KEYWORD_CANDIDATE_LIMIT).get(), FS_RETRY);
        const normalizedQuery = normalizeForSearch(query);
        if (!normalizedQuery) return [];
        const out: SearchHit[] = [];
        snap.docs.forEach((d) => {
            const data = d.data() as Record<string, unknown>;
            // Apply the post-Firestore filter pass (no-op if all filters were
            // already applied via `where`).
            if (!this.matchesPostFilters(data, filters)) return;

            const text = String(data.text ?? "");
            const summary = String(data.contextualSummary ?? "");
            const kw = Array.isArray(data.keywords) ? (data.keywords as string[]) : [];
            // Prefer the pre-normalized `searchText` field; fall back to a freshly
            // normalized haystack if the document was written before Phase 4.
            const precomputed = typeof data.searchText === "string" ? data.searchText : "";
            const hay = precomputed || normalizeForSearch([text, summary, kw.join(" ")].join(" "));
            const score = keywordScore(normalizedQuery, hay);
            if (score > 0) {
                out.push({
                    chunkId: d.id,
                    bookId: String(data.bookId ?? ""),
                    text,
                    contextualSummary: summary,
                    keywords: kw,
                    sectionType: String(data.sectionType ?? "other"),
                    pageNumber: (data.pageNumber as number) ?? null,
                    countryId: String(data.countryId ?? ""),
                    gradeId: String(data.gradeId ?? ""),
                    subjectId: String(data.subjectId ?? ""),
                    score,
                });
            }
        });
        out.sort((a, b) => b.score - a.score);
        return out.slice(0, limit);
    }

    async searchNodes(query: string, filters: SearchFilters, limit = 20): Promise<NodeSearchHit[]> {
        // Phase 4: same pattern as searchKeyword - pre-filter at Firestore level
        // (collection-group `nodes` query), normalized match against the
        // `searchText` field, fallback to building from title+content when the
        // field is missing. The collection-group query still scans every node
        // (no native FTS in Firestore), so the `bookId` equality filter is the
        // single biggest perf win when it's present.
        let q: FirebaseFirestore.Query = this.db.collectionGroup("nodes");
        if (filters.bookId) q = q.where("bookId", "==", filters.bookId);
        const snap = await withRetry(() => q.limit(KEYWORD_CANDIDATE_LIMIT).get(), FS_RETRY);
        const normalizedQuery = normalizeForSearch(query);
        if (!normalizedQuery) return [];
        const out: NodeSearchHit[] = [];
        snap.docs.forEach((d) => {
            const data = d.data() as Record<string, unknown>;
            if (!this.matchesPostFilters(data, filters)) return;

            const title = String(data.title ?? "");
            const content = String(data.content ?? "");
            const path = String(data.path ?? "");
            // Path-based country/grade filtering (the path encodes the hierarchy).
            if (filters.countryId && !path.startsWith(filters.countryId + "/")) return;
            if (filters.gradeId && filters.countryId && !path.startsWith(`${filters.countryId}/${filters.gradeId}/`)) return;

            const precomputed = typeof data.searchText === "string" ? data.searchText : "";
            const hay = precomputed || normalizeForSearch([title, content].join(" "));
            const score = keywordScore(normalizedQuery, hay);
            if (score > 0) {
                out.push({
                    nodeId: d.id,
                    bookId: String(data.bookId ?? ""),
                    title,
                    content,
                    type: String(data.type ?? "section"),
                    path,
                    pageNumber: (data.pageNumber as number) ?? null,
                    score,
                });
            }
        });
        out.sort((a, b) => b.score - a.score);
        return out.slice(0, limit);
    }

    /** Native Firestore Vector Search (findNearest) - production-grade semantic
     *  retrieval. Requires the Vector index (dimension 1536, COSINE).
     *  Phase 4: also exposes a `semanticSearchWithStats` variant that returns
     *  the verbose stats the /api/search route can surface in debug mode. */
    async semanticSearch(queryEmbedding: number[], filters: SearchFilters, limit = 20): Promise<SearchHit[]> {
        const result = await this.semanticSearchWithStats(queryEmbedding, filters, limit);
        return result.hits;
    }

    /**
     * Phase 4: same as `semanticSearch` but ALSO returns per-stage stats so the
     * API can surface them with `verbose=true`. The native findNearest path
     * reports the candidate set the vector index returned; the in-memory
     * fallback reports how many rows the in-memory cosine scan actually saw.
     * Either way, callers get a consistent shape to render in the UI.
     */
    async semanticSearchWithStats(
        queryEmbedding: number[],
        filters: SearchFilters,
        limit = 20,
    ): Promise<{ hits: SearchHit[]; stats: SemanticSearchStats }> {
        // Pre-filter at Firestore level using the most selective field (bookId) so
        // the in-memory cosine scan (when invoked) doesn't iterate every chunk in
        // the project. If the vector index is in place, Firestore still does the
        // ANN search over the filtered subset.
        const baseQ = this.applyFilters(this.db.collection("retrievalChunks"), filters);
        const capped = baseQ.limit(KEYWORD_CANDIDATE_LIMIT);

        try {
            const vectorQuery = capped.findNearest({
                vectorField: "embedding",
                queryVector: FieldValue.vector(queryEmbedding),
                distanceMeasure: "COSINE",
                limit,
            });
            // Wrap the vector search in withRetry - DEADLINE_EXCEEDED on findNearest
            // is always transient (index warming or short-lived network blip).
            const snap = await withRetry(() => vectorQuery.get(), FS_RETRY);
            const hits = snap.docs.map((d) => {
                const data = d.data() as Record<string, unknown>;
                const dist = (d as unknown as { distance?: number }).distance ?? 0;
                return {
                    chunkId: d.id,
                    bookId: String(data.bookId ?? ""),
                    text: String(data.text ?? ""),
                    contextualSummary: String(data.contextualSummary ?? ""),
                    keywords: Array.isArray(data.keywords) ? (data.keywords as string[]) : [],
                    sectionType: String(data.sectionType ?? "other"),
                    pageNumber: (data.pageNumber as number) ?? null,
                    countryId: String(data.countryId ?? ""),
                    gradeId: String(data.gradeId ?? ""),
                    subjectId: String(data.subjectId ?? ""),
                    score: 1 - dist, // cosine distance to similarity
                };
            });
            return {
                hits,
                stats: {
                    totalCandidatesFetched: snap.docs.length,
                    totalAfterFilter: snap.docs.length,
                    totalWithEmbeddings: snap.docs.length,
                    emptyOrShortEmbeddings: 0,
                    backend: "vector_index",
                },
            };
        } catch {
            // Fallback: if Vector index isn't created yet or retries exhausted,
            // fall back to in-memory cosine scan so the admin still gets results.
            return this.semanticSearchInMemoryWithStats(queryEmbedding, filters, limit, capped);
        }
    }

    private async semanticSearchInMemory(
        queryEmbedding: number[],
        filters: SearchFilters,
        limit: number,
    ): Promise<SearchHit[]> {
        const result = await this.semanticSearchInMemoryWithStats(
            queryEmbedding,
            filters,
            limit,
            this.applyFilters(this.db.collection("retrievalChunks"), filters).limit(
                KEYWORD_CANDIDATE_LIMIT,
            ),
        );
        return result.hits;
    }

    /**
     * Phase 4: in-memory cosine fallback with verbose stats. Iterates the
     * pre-filtered (most-selective-field) subset, drops anything that doesn't
     * have a full 1536-dim embedding, scores with raw dot product, and returns
     * the top-N. The `backend` stat is set to `"in_memory"` so callers can tell
     * the difference between a native vector-index hit and the fallback.
     */
    private async semanticSearchInMemoryWithStats(
        queryEmbedding: number[],
        filters: SearchFilters,
        limit: number,
        baseQ: FirebaseFirestore.Query,
    ): Promise<{ hits: SearchHit[]; stats: SemanticSearchStats }> {
        const snap = await withRetry(() => baseQ.get(), FS_RETRY);
        const totalCandidatesFetched = snap.docs.length;
        const scored: Array<{ hit: SearchHit; dot: number }> = [];
        let totalWithEmbeddings = 0;
        let emptyOrShortEmbeddings = 0;
        snap.docs.forEach((d) => {
            const data = d.data() as Record<string, unknown> & {
                embedding?: { toArray?: () => number[] } | number[];
            };
            if (!this.matchesPostFilters(data, filters)) return;
            let emb: number[] | null = null;
            const e = data.embedding;
            if (Array.isArray(e)) emb = e;
            else if (e && typeof e === "object" && typeof e.toArray === "function") emb = e.toArray();
            if (!emb || emb.length !== EMBEDDING_DIMENSIONS) {
                emptyOrShortEmbeddings++;
                return;
            }
            totalWithEmbeddings++;
            let dot = 0;
            for (let i = 0; i < emb.length; i++) dot += emb[i] * queryEmbedding[i];
            scored.push({
                hit: {
                    chunkId: d.id,
                    bookId: String(data.bookId ?? ""),
                    text: String(data.text ?? ""),
                    contextualSummary: String(data.contextualSummary ?? ""),
                    keywords: Array.isArray(data.keywords) ? (data.keywords as string[]) : [],
                    sectionType: String(data.sectionType ?? "other"),
                    pageNumber: (data.pageNumber as number) ?? null,
                    countryId: String(data.countryId ?? ""),
                    gradeId: String(data.gradeId ?? ""),
                    subjectId: String(data.subjectId ?? ""),
                    score: dot,
                },
                dot,
            });
        });
        scored.sort((a, b) => b.dot - a.dot);
        return {
            hits: scored.slice(0, limit).map((s) => s.hit),
            stats: {
                totalCandidatesFetched,
                totalAfterFilter: totalCandidatesFetched,
                totalWithEmbeddings,
                emptyOrShortEmbeddings,
                backend: "in_memory",
            },
        };
    }

    async deleteBook(id: string): Promise<void> {
        const batch = this.db.batch();
        for (const sub of ["nodes", "stages", "audit"]) {
            const snap = await withRetry(
                () => this.db.collection(`books/${id}/${sub}`).get(),
                FS_RETRY,
            );
            snap.docs.forEach((d) => batch.delete(d.ref));
        }
        const versions = await withRetry(
            () => this.db.collection(`bookVersions/${id}/versions`).get(),
            FS_RETRY,
        );
        versions.docs.forEach((d) => batch.delete(d.ref));
        const chunks = await withRetry(
            () => this.db.collection("retrievalChunks").where("bookId", "==", id).get(),
            FS_RETRY,
        );
        chunks.docs.forEach((d) => batch.delete(d.ref));
        batch.delete(this.bookRef(id));
        await withRetry(() => batch.commit(), FS_RETRY);
    }

    async runRetentionCleanup(retentionDays = 30): Promise<{ removedVersions: number; removedChunks: number }> {
        const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
        let removedVersions = 0;
        let removedChunks = 0;
        // Iterate books (no collection-group index needed), then their version
        // subcollections, filtering isActive + age in memory. Single-equality chunk
        // reads by bookId are index-safe; version is filtered in memory.
        const booksSnap = await withRetry(() => this.db.collection("books").get(), FS_RETRY);
        for (const bookDoc of booksSnap.docs) {
            const bookId = bookDoc.id;
            const versionsSnap = await withRetry(
                () => this.db.collection(`bookVersions/${bookId}/versions`).get(),
                FS_RETRY,
            );
            for (const vDoc of versionsSnap.docs) {
                const data = vDoc.data() as {
                    createdAt?: string;
                    isActive?: boolean;
                    version?: number;
                };
                if (data.isActive !== false) continue;
                const ts = data.createdAt ? Date.parse(data.createdAt) : 0;
                if (ts > cutoff || data.version == null) continue;
                const chunkSnap = await withRetry(
                    () => this.db.collection("retrievalChunks").where("bookId", "==", bookId).get(),
                    FS_RETRY,
                );
                const staleChunks = chunkSnap.docs.filter((d) => d.get("version") === data.version);
                removedChunks += staleChunks.length;
                const batch = this.db.batch();
                staleChunks.forEach((d) => batch.delete(d.ref));
                const nodeSnap = await withRetry(() => this.nodesCol(bookId).get(), FS_RETRY);
                nodeSnap.docs.filter((d) => d.get("version") === data.version).forEach((d) => batch.delete(d.ref));
                batch.delete(vDoc.ref);
                await withRetry(() => batch.commit(), FS_RETRY);
                removedVersions++;
            }
        }
        return { removedVersions, removedChunks };
    }
}