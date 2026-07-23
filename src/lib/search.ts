import { getRepository } from "@/lib/storage";
import type { SearchHit, SearchFilters, NodeSearchHit } from "@/lib/storage/types";
import { embedQuery, aiMode } from "@/lib/ai";
import { db } from "@/db";
import { books as booksTable } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { extractSnippet, extractKeywords } from "@/lib/arabic-text";
import {
  weightedRRF,
  applyScoreThreshold,
  type RrfFusedItem,
} from "@/lib/ranking";
import { EMBEDDING_DIMENSIONS } from "@/config/embedding.config";

/**
 * Unified search engine (Phase 3 — hybrid).
 *
 * Three retrieval modes, each with a graceful-degradation story:
 *  - "keyword"  : instant FTS5/tsvector search across chunks + nodes.
 *  - "semantic" : meaning-based retrieval via embedQuery + repo.semanticSearch.
 *  - "hybrid"   : run BOTH keyword and semantic in parallel and merge via
 *                 weighted Reciprocal Rank Fusion. This is the default when
 *                 AI is live; when AI is in mock mode the orchestrator
 *                 transparently downgrades to keyword so the UI always
 *                 returns something.
 *
 * Both "keyword" and "hybrid" merge chunk + node results through the same
 * weightedRRF kernel so the result shape, ordering, and thresholding are
 * identical regardless of which mode the caller picked.
 */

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

/* ----------------------------- Types ----------------------------- */

export type SearchMode = "keyword" | "semantic" | "hybrid";

export interface SearchParams {
  query: string;
  mode?: SearchMode;
  filters?: SearchFilters;
  limit?: number;
  /** Optional minimum score threshold (applied after RRF). */
  minScore?: number;
}

/** A chunk hit enriched with the snippet/highlight data computed at the API. */
export interface SearchHitWithSnippet extends SearchHit {
  snippet: string;
  matchPositions: number[];
}

/** A node hit enriched with the snippet/highlight data computed at the API. */
export interface NodeSearchHitWithSnippet extends NodeSearchHit {
  snippet: string;
  matchPositions: number[];
}

/** Detailed stats (only populated when `verbose=true` is passed to the API). */
export interface SearchStats {
  totalCandidatesFetched: number;
  totalAfterFilter: number;
  totalWithEmbeddings: number;
  emptyOrShortEmbeddings: number;
}

export interface GroupedResults {
  chunks: Array<SearchHitWithSnippet & { bookTitle: string }>;
  nodes: Array<NodeSearchHitWithSnippet & { bookTitle: string }>;
  /** The mode the caller requested. */
  mode: SearchMode;
  /** The mode that actually ran (may differ due to AI-mock fallback). */
  modeUsed: SearchMode;
  total: number;
  /** Wall-clock time for the search, in milliseconds. */
  searchTimeMs: number;
  /** Whether the orchestrator downgraded (e.g. hybrid → keyword because AI is mock). */
  fellBack: boolean;
  /** Populated only when the caller passed `verbose=true`. */
  stats?: SearchStats;
  /** Populated on error so the UI can show the message without throwing. */
  error?: string;
}

/** Back-compat alias for older callers that still read `chunkHits` / `nodeHits`. */
export type LegacyGroupedResults = Omit<GroupedResults, "chunks" | "nodes"> & {
  chunkHits: GroupedResults["chunks"];
  nodeHits: GroupedResults["nodes"];
};

/** Accessor returning the chunk-level id from a SearchHit. */
const chunkKeyOf = (h: unknown): string | undefined =>
  (h as { chunkId?: string }).chunkId;

/** Accessor returning the node-level id from a NodeSearchHit. */
const nodeKeyOf = (h: unknown): string | undefined =>
  (h as { nodeId?: string }).nodeId;

/* ----------------------------- Title lookup ----------------------------- */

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
    // Phase 4: batched repo lookup. The repo (Firestore or SQL) implements
    // getBooksByIds() with a single round-trip (Firestore getAll, SQL
    // "WHERE id IN (...)"). This replaces the previous N+1 Promise.all of
    // per-id getBook calls, which was a hot spot on Firestore-only
    // deployments (one network round trip per book id in the result page).
    const repo = getRepository();
    const stillMissing = missing.filter((id) => !cache.has(id));
    if (stillMissing.length) {
      try {
        const map = await repo.getBooksByIds(stillMissing);
        for (const [id, summary] of map) {
          if (summary && typeof summary.title === "string") cache.set(id, summary.title);
        }
      } catch {
        /* repo lacks getBooksByIds or the call failed; fall through to per-id fallback */
      }
      // Per-id fallback for any id still missing from the cache (e.g.
      // repos that do not implement getBooksByIds, or rows that do not exist).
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

function snippetForChunk(hit: SearchHit, queryTerms: string[]): { snippet: string; matchPositions: number[] } {
  return extractSnippet(hit.text, queryTerms, SEARCH_CONFIG.SNIPPET_CONTEXT_CHARS);
}

function snippetForNode(hit: NodeSearchHit, queryTerms: string[]): { snippet: string; matchPositions: number[] } {
  // Node content can be long — we still center the snippet on the FIRST
  // match in title+content (the extractSnippet helper scans the full string).
  const haystack = `${hit.title}\n${hit.content}`;
  const { snippet, matchPositions } = extractSnippet(haystack, queryTerms, SEARCH_CONFIG.SNIPPET_CONTEXT_CHARS);
  // matchPositions are offsets in the concatenated haystack. Translate them
  // back to offsets in `content` (the user-facing field) by subtracting the
  // title length + the newline separator, clamped to the content range.
  const titleLen = hit.title.length;
  const offsetShift = titleLen + 1; // +1 for the \n
  const adjusted = matchPositions
    .map((p) => p - offsetShift)
    .filter((p) => p >= 0 && p < hit.content.length);
  return { snippet, matchPositions: adjusted };
}

/* ----------------------------- Orchestrator ----------------------------- */

/**
 * Resolve the effective mode for a given request. Applies auto-mode logic:
 *  - "hybrid" is the default when AI is live (it always returns the best
 *    result, keyword + semantic blended via RRF).
 *  - When AI is in mock mode, hybrid auto-downgrades to keyword.
 *  - Explicit "semantic" requests with mock AI also downgrade to keyword,
 *    but `fellBack` is set so the UI can show a badge.
 */
function resolveMode(requested: SearchMode | undefined, liveAi: boolean): {
  mode: SearchMode;
  modeUsed: SearchMode;
  fellBack: boolean;
} {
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

export async function search(params: SearchParams): Promise<GroupedResults> {
  const start = Date.now();
  const repo = getRepository();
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
      fellBack: false,
    };
  }

  const liveAi = aiMode() === "live";
  const { mode, modeUsed, fellBack } = resolveMode(params.mode, liveAi);
  const candidates = Math.max(limit, SEARCH_CONFIG.MAX_CANDIDATES_FOR_FUSION);

  // Pull the keyword stream first — it's always available, and is the
  // fallback when semantic is unavailable or fails.
  const keywordPromise = repo
    .searchKeyword(query, filters, candidates)
    .catch(() => [] as SearchHit[]);
  const nodePromise = repo
    .searchNodes(query, filters, candidates)
    .catch(() => [] as NodeSearchHit[]);

  let chunkHits: SearchHit[] = [];
  let nodeHits: NodeSearchHit[] = [];
  let semanticHits: SearchHit[] = [];

  if (modeUsed === "semantic") {
    // Pure-semantic mode: ignore keyword hits for chunks, but still keep
    // node matches (they're structural and never found by semantic search).
    try {
      const qvec = await embedQuery(query);
      const [, nh, sem] = await Promise.all([keywordPromise, nodePromise, repo.semanticSearch(qvec, filters, candidates)]);
      // Use semantic for chunks; ignore keyword chunks (per spec, semantic mode is "pure").
      chunkHits = sem;
      nodeHits = nh;
    } catch {
      // Embedding failed → fall back to keyword.
      const [kw, nh] = await Promise.all([keywordPromise, nodePromise]);
      chunkHits = kw;
      nodeHits = nh;
    }
  } else if (modeUsed === "hybrid") {
    // Hybrid: run BOTH signals in parallel and fuse via weightedRRF.
    let semError: unknown = null;
    const semPromise = liveAi
      ? embedQuery(query)
        .then((v) => repo.semanticSearch(v, filters, candidates))
        .catch((e) => {
          semError = e;
          return [] as SearchHit[];
        })
      : Promise.resolve([] as SearchHit[]);

    const [kw, nh, sem] = await Promise.all([keywordPromise, nodePromise, semPromise]);
    if (semError) {
      // Semantic failed — treat as pure keyword for this request and flag the fallback.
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
    // Pure keyword mode.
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

/* ----------------------------- Finalization ----------------------------- */

interface FinalizeInput {
  mode: SearchMode;
  modeUsed: SearchMode;
  fellBack: boolean;
  chunkHits: SearchHit[];
  nodeHits: NodeSearchHit[];
  /** Only populated in hybrid mode. Empty otherwise. */
  semanticHits: SearchHit[];
  start: number;
  limit: number;
  minScore: number;
  query: string;
  stats: SearchStats | undefined;
}

async function finalize(input: FinalizeInput): Promise<GroupedResults> {
  const {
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
  } = input;
  const queryTerms = extractKeywords(query);

  let fusedChunks: Array<SearchHitWithSnippet>;
  if (modeUsed === "hybrid" && semanticHits.length > 0) {
    fusedChunks = fuseChunkHits(chunkHits, semanticHits, limit, minScore, queryTerms);
  } else {
    // Keyword-only or semantic-only: just take the top-K from the source list.
    const deduped = dedupeHitsById(chunkHits);
    const limited = minScore > 0 ? applyScoreThreshold(deduped, minScore) : deduped;
    fusedChunks = limited.slice(0, limit).map((h) => withSnippet(h, queryTerms));
  }

  // Nodes are always keyword-driven (semantic doesn't search structural titles).
  // Still RRF-merge if both lists ever produce node hits; for now there's only
  // one list, so we just dedupe + sort by score.
  const dedupedNodes = dedupeNodesById(nodeHits);
  const limitedNodes = minScore > 0 ? applyScoreThreshold(dedupedNodes, minScore) : dedupedNodes;
  const fusedNodes: Array<NodeSearchHitWithSnippet> = limitedNodes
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
    fellBack,
    stats: input.stats,
  };
}

/* ----------------------------- Fusion ----------------------------- */

function fuseChunkHits(
  keywordHits: SearchHit[],
  semanticHits: SearchHit[],
  limit: number,
  minScore: number,
  queryTerms: string[],
): Array<SearchHitWithSnippet> {
  const fused: Array<RrfFusedItem<SearchHit>> = weightedRRF<SearchHit>(
    [
      { name: "keyword", weight: SEARCH_CONFIG.KEYWORD_WEIGHT, items: keywordHits },
      { name: "semantic", weight: SEARCH_CONFIG.SEMANTIC_WEIGHT, items: semanticHits },
    ],
    { k: SEARCH_CONFIG.RRF_K, getKey: chunkKeyOf },
  );
  const filtered = minScore > 0 ? applyScoreThreshold(fused, minScore) : fused;
  return filtered.slice(0, limit).map((h) => withSnippet(h, queryTerms));
}

/**
 * Apply a snippet + matchPositions to any hit-like object (plain SearchHit or
 * an RRF-fused item that also carries the fusion metadata). The extra RRF
 * fields are preserved on the result.
 */
function withSnippet<T extends SearchHit>(hit: T, queryTerms: string[]): T & SearchHitWithSnippet {
  const { snippet, matchPositions } = snippetForChunk(hit, queryTerms);
  return { ...hit, snippet, matchPositions };
}

function withNodeSnippet<T extends NodeSearchHit>(
  hit: T,
  queryTerms: string[],
): T & NodeSearchHitWithSnippet {
  const { snippet, matchPositions } = snippetForNode(hit, queryTerms);
  return { ...hit, snippet, matchPositions };
}

/* ----------------------------- Dedupe ----------------------------- */

function dedupeHitsById(hits: SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  const out: SearchHit[] = [];
  for (const h of hits) {
    if (seen.has(h.chunkId)) continue;
    seen.add(h.chunkId);
    out.push(h);
  }
  return out;
}

function dedupeNodesById(hits: NodeSearchHit[]): NodeSearchHit[] {
  const seen = new Set<string>();
  const out: NodeSearchHit[] = [];
  for (const h of hits) {
    if (seen.has(h.nodeId)) continue;
    seen.add(h.nodeId);
    out.push(h);
  }
  return out;
}

// EMBEDDING_DIMENSIONS is referenced indirectly (semanticSearch already
// enforces it). Keep the import to make the contract explicit at the call site.
void EMBEDDING_DIMENSIONS;
