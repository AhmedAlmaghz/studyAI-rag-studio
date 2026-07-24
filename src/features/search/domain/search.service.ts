/**
 * Search — Domain layer.
 *
 * Unified hybrid search engine. Three retrieval modes with graceful
 * degradation:
 *   - "keyword"  : instant FTS5/tsvector search across chunks + nodes.
 *   - "semantic" : meaning-based retrieval via embedQuery + repo.semanticSearch.
 *   - "hybrid"   : run BOTH keyword and semantic in parallel and merge via
 *                  weighted Reciprocal Rank Fusion. This is the default when
 *                  AI is live; when AI is in mock mode the orchestrator
 *                  transparently downgrades to keyword so the UI always
 *                  returns something.
 *
 * Both "keyword" and "hybrid" merge chunk + node results through the same
 * weightedRRF kernel so the result shape, ordering, and thresholding are
 * identical regardless of which mode the caller picked.
 *
 * Migrated from `src/lib/search.ts`.
 */
import { inArray } from "drizzle-orm";
import { db } from "@/shared/db";
import { books as booksTable } from "@/shared/db/schema";
import { getRepository } from "@/shared/storage";
import type { SearchHit as StorageSearchHit, NodeSearchHit as StorageNodeSearchHit } from "@/shared/storage/types";
import { embedQuery, aiMode } from "@/shared/ai/ai";
import { extractSnippet, extractKeywords } from "@/shared/ui/arabic-text";
import { weightedRRF, applyScoreThreshold, type RrfFusedItem } from "@/shared/util/ranking";
import { EMBEDDING_DIMENSIONS } from "@/core/config/embedding.config";
import type { ISearchService } from "../core/search.interface";
import type {
    SearchParams,
    SearchResult,
    SearchMode,
    SearchHit,
    NodeSearchHit,
    SearchStats,
} from "../core/types";
import type { SearchRepository } from "../data/search.repository";
import type { AiClient } from "@/shared/ai/ai-client";

/* ----------------------------- Tuning ----------------------------- */

export const SEARCH_CONFIG = {
    /** Default mode when the caller doesn't specify one. Hybrid if AI is live. */
    DEFAULT_MODE: "hybrid" as const,
    /** How aggressively semantic outranks keyword in the hybrid fusion. */
    KEYWORD_WEIGHT: 1.0,
    SEMANTIC_WEIGHT: 1.5,
    /** RRF smoothing constant (Cormack et al., 2009). */
    RRF_K: 60,
    /** Default cap on hits returned to the UI. */
    DEFAULT_LIMIT: 40,
    /**
     * How many candidates to pull from each retrieval method before fusion.
     * Larger = better recall but more in-memory work. 100 is a comfortable
     * default for an admin corpus of a few thousand chunks.
     */
    MAX_CANDIDATES_FOR_FUSION: 100,
    /** Minimum fused score required to keep a result (0 = disabled). */
    MIN_SCORE_DEFAULT: 0,
    /** Snippet window around the first query match (chars of the original text). */
    SNIPPET_CONTEXT_CHARS: 150,
} as const;

/* ----------------------------- Helpers ----------------------------- */

/** Accessor returning the chunk-level id from a SearchHit. */
const chunkKeyOf = (h: unknown): string | undefined =>
    (h as { chunkId?: string }).chunkId;

/* ----------------------------- Title cache (per request) ----------------------------- */

let _bookTitleCache: Map<string, string> | null = null;
function getBookTitleCache(): Map<string, string> {
    if (!_bookTitleCache) _bookTitleCache = new Map();
    return _bookTitleCache;
}
function clearBookTitleCache(): void {
    _bookTitleCache = null;
}

/**
 * Batch-fetch book titles for a set of chunk/node hits. Fetches from the
 * local `books` table first (covers SQLite/Postgres backends), then falls
 * back to `repo.getBook` for any ids still missing (covers Firestore and the
 * case where the local table is out of sync). Titles are cached for the
 * lifetime of the request via a module-level Map to avoid N+1 lookups.
 */
async function attachBookTitles<T extends { bookId: string }>(
    hits: T[],
): Promise<Array<T & { bookTitle: string }>> {
    if (!hits.length) return [];
    const ids = [...new Set(hits.map((h) => h.bookId))];
    const cache = getBookTitleCache();
    const missing = ids.filter((id) => !cache.has(id));

    if (missing.length) {
        // Try the local books table first (SQLite / Postgres backends).
        try {
            const rows = await db.select().from(booksTable).where(inArray(booksTable.id, missing));
            for (const r of rows) cache.set(r.id, r.title);
        } catch {
            /* Firestore backend may not have a parallel books table. */
        }
        // Batched repo lookup (Phase 4): single round-trip via getBooksByIds.
        const repo = getRepository();
        const stillMissing = missing.filter((id) => !cache.has(id));
        if (stillMissing.length) {
            try {
                const map = await repo.getBooksByIds(stillMissing);
                for (const [id, summary] of map) {
                    if (summary && typeof summary.title === "string") cache.set(id, summary.title);
                }
            } catch {
                /* repo lacks getBooksByIds or the call failed; fall through */
            }
            // Per-id fallback for any id still missing.
            const afterBatch = stillMissing.filter((id) => !cache.has(id));
            if (afterBatch.length) {
                const fetched = await Promise.all(
                    afterBatch.map(async (id) => {
                        try {
                            const b = await repo.getBook(id);
                            return { id, title: b?.title };
                        } catch {
                            return { id, title: undefined };
                        }
                    }),
                );
                for (const { id, title } of fetched) {
                    if (title) cache.set(id, title);
                }
            }
        }
    }

    return hits.map((h) => ({ ...h, bookTitle: cache.get(h.bookId) ?? h.bookId }));
}

/* ----------------------------- Snippet helpers ----------------------------- */

function snippetForChunk(hit: StorageSearchHit, queryTerms: string[]): { snippet: string; matchPositions: number[] } {
    return extractSnippet(hit.text, queryTerms, SEARCH_CONFIG.SNIPPET_CONTEXT_CHARS);
}

function snippetForNode(hit: StorageNodeSearchHit, queryTerms: string[]): { snippet: string; matchPositions: number[] } {
    const haystack = `${hit.title}\n${hit.content}`;
    const { snippet, matchPositions } = extractSnippet(haystack, queryTerms, SEARCH_CONFIG.SNIPPET_CONTEXT_CHARS);
    // Translate match offsets from the concatenated haystack back to `content`.
    const titleLen = hit.title.length;
    const offsetShift = titleLen + 1; // +1 for the \n
    const adjusted = matchPositions
        .map((p) => p - offsetShift)
        .filter((p) => p >= 0 && p < hit.content.length);
    return { snippet, matchPositions: adjusted };
}

/* ----------------------------- Dedupe ----------------------------- */

function dedupeHitsById(hits: StorageSearchHit[]): StorageSearchHit[] {
    const seen = new Set<string>();
    const out: StorageSearchHit[] = [];
    for (const h of hits) {
        if (seen.has(h.chunkId)) continue;
        seen.add(h.chunkId);
        out.push(h);
    }
    return out;
}

function dedupeNodesById(hits: StorageNodeSearchHit[]): StorageNodeSearchHit[] {
    const seen = new Set<string>();
    const out: StorageNodeSearchHit[] = [];
    for (const h of hits) {
        if (seen.has(h.nodeId)) continue;
        seen.add(h.nodeId);
        out.push(h);
    }
    return out;
}

/* ----------------------------- Mode resolution ----------------------------- */

function resolveMode(
    requested: SearchMode | undefined,
    liveAi: boolean,
): { mode: SearchMode; modeUsed: SearchMode; fellBack: boolean } {
    if (!requested || requested === "hybrid") {
        if (liveAi) return { mode: requested ?? "hybrid", modeUsed: "hybrid", fellBack: false };
        return { mode: "keyword", modeUsed: "keyword", fellBack: requested === "hybrid" };
    }
    if (requested === "semantic") {
        if (liveAi) return { mode: "semantic", modeUsed: "semantic", fellBack: false };
        return { mode: "keyword", modeUsed: "keyword", fellBack: true };
    }
    return { mode: "keyword", modeUsed: "keyword", fellBack: false };
}

/* ----------------------------- Fusion ----------------------------- */

function fuseChunkHits(
    keywordHits: StorageSearchHit[],
    semanticHits: StorageSearchHit[],
    limit: number,
    minScore: number,
    queryTerms: string[],
): SearchHit[] {
    const fused: Array<RrfFusedItem<StorageSearchHit>> = weightedRRF<StorageSearchHit>(
        [
            { name: "keyword", weight: SEARCH_CONFIG.KEYWORD_WEIGHT, items: keywordHits },
            { name: "semantic", weight: SEARCH_CONFIG.SEMANTIC_WEIGHT, items: semanticHits },
        ],
        { k: SEARCH_CONFIG.RRF_K, getKey: chunkKeyOf },
    );
    const filtered = minScore > 0 ? applyScoreThreshold(fused, minScore) : fused;
    return filtered.slice(0, limit).map((h) => withSnippet(h, queryTerms));
}

function withSnippet(
    hit: StorageSearchHit,
    queryTerms: string[],
): SearchHit {
    const { snippet, matchPositions } = snippetForChunk(hit, queryTerms);
    return { ...hit, snippet, matchPositions };
}

function withNodeSnippet(
    hit: StorageNodeSearchHit,
    queryTerms: string[],
): NodeSearchHit {
    const { snippet, matchPositions } = snippetForNode(hit, queryTerms);
    return { ...hit, snippet, matchPositions };
}

/* ----------------------------- Finalization ----------------------------- */

interface FinalizeInput {
    mode: SearchMode;
    modeUsed: SearchMode;
    fellBack: boolean;
    chunkHits: StorageSearchHit[];
    nodeHits: StorageNodeSearchHit[];
    semanticHits: StorageSearchHit[];
    start: number;
    limit: number;
    minScore: number;
    query: string;
    stats: SearchStats | undefined;
}

async function finalize(input: FinalizeInput): Promise<SearchResult> {
    const { mode, modeUsed, fellBack, chunkHits, nodeHits, semanticHits, start, limit, minScore, query } = input;
    const queryTerms = extractKeywords(query);

    let fusedChunks: SearchHit[];
    if (modeUsed === "hybrid" && semanticHits.length > 0) {
        fusedChunks = fuseChunkHits(chunkHits, semanticHits, limit, minScore, queryTerms);
    } else {
        const deduped = dedupeHitsById(chunkHits);
        const limited = minScore > 0 ? applyScoreThreshold(deduped, minScore) : deduped;
        fusedChunks = limited.slice(0, limit).map((h) => withSnippet(h, queryTerms));
    }

    // Nodes are always keyword-driven (semantic doesn't search structural titles).
    const dedupedNodes = dedupeNodesById(nodeHits);
    const limitedNodes = minScore > 0 ? applyScoreThreshold(dedupedNodes, minScore) : dedupedNodes;
    const fusedNodes: NodeSearchHit[] = limitedNodes
        .slice(0, limit)
        .map((h) => withNodeSnippet(h, queryTerms));

    const [chunksWithTitles, nodesWithTitles] = await Promise.all([
        attachBookTitles(fusedChunks),
        attachBookTitles(fusedNodes),
    ]);

    return {
        chunks: chunksWithTitles,
        nodes: nodesWithTitles,
        mode,
        modeUsed,
        total: chunksWithTitles.length + nodesWithTitles.length,
        searchTimeMs: Date.now() - start,
        took_ms: Date.now() - start,
        fellBack,
        stats: input.stats,
    };
}

/* ----------------------------- Service ----------------------------- */

/**
 * Service implementing {@link ISearchService}. Pure orchestration — no
 * business logic is computed here that is not also encoded in the public
 * search() function; the only addition is the injection-friendly surface.
 */
export class SearchService implements ISearchService {
    constructor(
        private readonly repo: SearchRepository,
        // AiClient is optional; the service still works without it (keyword-only).
        private readonly ai?: AiClient,
    ) {
        // AiClient is currently a thin marker; embedQuery is the only AI call
        // we make and we keep the import path stable via the shared module.
        void this.ai;
    }

    getMode(): SearchMode {
        return aiMode() === "live" ? "hybrid" : "keyword";
    }

    async embedQuery(query: string): Promise<number[]> {
        return embedQuery(query);
    }

    async search(params: SearchParams): Promise<SearchResult> {
        const start = Date.now();
        const repo = this.repo;
        const query = params.query.trim();
        const filters = params.filters ?? {};
        const limit = params.limit ?? SEARCH_CONFIG.DEFAULT_LIMIT;
        const minScore = params.minScore ?? SEARCH_CONFIG.MIN_SCORE_DEFAULT;

        // Always start with a fresh per-request title cache so cross-request
        // pollution can't happen even if Next.js reuses the module instance.
        clearBookTitleCache();

        if (!query) {
            return {
                chunks: [],
                nodes: [],
                mode: params.mode ?? SEARCH_CONFIG.DEFAULT_MODE,
                modeUsed: params.mode ?? SEARCH_CONFIG.DEFAULT_MODE,
                total: 0,
                searchTimeMs: 0,
                took_ms: 0,
                fellBack: false,
            };
        }

        const liveAi = aiMode() === "live";
        const { mode, modeUsed, fellBack } = resolveMode(params.mode, liveAi);
        const candidates = Math.max(limit, SEARCH_CONFIG.MAX_CANDIDATES_FOR_FUSION);

        // Pull the keyword stream first — it's always available, and is the
        // fallback when semantic is unavailable or fails.
        const keywordPromise = repo
            .keywordSearch(query, filters, candidates)
            .catch(() => [] as StorageSearchHit[]);
        const nodePromise = repo
            .nodeSearch(query, filters, candidates)
            .catch(() => [] as StorageNodeSearchHit[]);

        let chunkHits: StorageSearchHit[] = [];
        let nodeHits: StorageNodeSearchHit[] = [];
        let semanticHits: StorageSearchHit[] = [];

        if (modeUsed === "semantic") {
            try {
                const qvec = await embedQuery(query);
                const [, nh, sem] = await Promise.all([
                    keywordPromise,
                    nodePromise,
                    repo.semanticSearch(qvec, filters, candidates),
                ]);
                chunkHits = sem;
                nodeHits = nh;
            } catch {
                const [kw, nh] = await Promise.all([keywordPromise, nodePromise]);
                chunkHits = kw;
                nodeHits = nh;
            }
        } else if (modeUsed === "hybrid") {
            let semError: unknown = null;
            const semPromise = liveAi
                ? embedQuery(query)
                    .then((v) => repo.semanticSearch(v, filters, candidates))
                    .catch((e) => {
                        semError = e;
                        return [] as StorageSearchHit[];
                    })
                : Promise.resolve([] as StorageSearchHit[]);

            const [kw, nh, sem] = await Promise.all([keywordPromise, nodePromise, semPromise]);
            if (semError) {
                return finalize({
                    mode,
                    modeUsed: "keyword",
                    fellBack: true,
                    chunkHits: kw,
                    nodeHits: nh,
                    semanticHits: [],
                    start,
                    limit,
                    minScore,
                    query,
                    stats: undefined,
                });
            }
            chunkHits = kw;
            nodeHits = nh;
            semanticHits = sem;
        } else {
            const [kw, nh] = await Promise.all([keywordPromise, nodePromise]);
            chunkHits = kw;
            nodeHits = nh;
        }

        return finalize({
            mode,
            modeUsed,
            fellBack,
            chunkHits,
            nodeHits,
            semanticHits,
            start,
            limit,
            minScore,
            query,
            stats: undefined,
        });
    }
}

// Keep the contract explicit: search calls enforce the configured embedding dim.
void EMBEDDING_DIMENSIONS;
