/**
 * Result-ranking utilities for the search pipeline (Phase 3 â€” hybrid search).
 *
 * The core algorithm is **Reciprocal Rank Fusion (RRF)** introduced by Cormack
 * et al. (2009) in "Reciprocal Rank Fusion outperforms Condorcet and individual
 * Rank Learning Methods". It is a simple, parameter-light, and well-studied
 * way to combine multiple ranked lists into a single ranking.
 *
 * For each item that appears in any input list, its fused score is:
 *
 *     rrfScore = خ£  weight_i / (k + rank_i)
 *
 * where `rank_i` is 1-based and the sum runs over every list the item appears
 * in. Items not present in a list contribute 0 from that list. The `k` constant
 * (default 60, the value used in the original paper) controls how much the
 * rank position matters: a large `k` makes the score less sensitive to small
 * rank changes. The fusion is order-preserving and monotone, so the top-K of
 * the fused list almost always overlaps with the top-K of the constituent
 * lists.
 *
 * Every function in this module is **pure** (no I/O, no side effects, no
 * mutation of inputs) so the result is deterministic and easy to unit-test.
 */

/* ------------------------------------------------------------------ *
 *  Public types
 * ------------------------------------------------------------------ */

/**
 * Reserved for future marker / branding use. RRF does NOT require any
 * specific field shape on the items it operates on â€” the stable key used to
 * merge items across lists is obtained via {@link RrfOptions.getKey}, which
 * defaults to reading the `id` field. Use this interface for branding if
 * you want to prevent accidental mix-ups at the type level.
 */
export interface RrfItem {
    readonly _rrfItemBrand?: unique symbol;
}

/** A single item returned by RRF, enriched with fusion metadata. */
export type RrfFusedItem<T> = T & {
    /** The fused score (sum of `weight/(k+rank)` across all contributing lists). */
    score: number;
    /** Alias of `score` â€” kept for clarity in callers that care about the RRF math. */
    rrfScore: number;
    /** Names of the input lists that contributed to this item's score. */
    sources: string[];
    /** 1-based rank of this item in each contributing list (parallel to `sources`). */
    ranks: number[];
    /** Optional per-source weights, parallel to `sources` (only set by `weightedRRF`). */
    weights?: number[];
};

/** A weighted list for {@link weightedRRF}. */
export interface WeightedRrfList<T> {
    /** Stable name of the list (e.g. "keyword", "semantic"). Used in `sources`. */
    name: string;
    /** Multiplier applied to the RRF contribution from this list. */
    weight: number;
    /** Items in rank order (best first). */
    items: ReadonlyArray<T>;
}

/** Options shared by every RRF call. */
export interface RrfOptions {
    /** Smoothing constant (default 60, per the original RRF paper). */
    k?: number;
    /**
     * Optional accessor returning the stable key used to merge an item across
     * lists. Defaults to `(item) => item.id`. Use this when your item type
     * doesn't have an `id` field (e.g. `SearchHit` uses `chunkId`,
     * `NodeSearchHit` uses `nodeId`).
     */
    getKey?: (item: unknown) => string | undefined;
}

/* ------------------------------------------------------------------ *
 *  Reciprocal Rank Fusion
 * ------------------------------------------------------------------ */

/**
 * Combine N ranked lists into a single ranking using Reciprocal Rank Fusion.
 *
 * Each input list is assumed to be sorted best-first (rank 1 = best). The
 * result is sorted by the fused score descending. Items are deep-merged across
 * lists by their key (see {@link RrfOptions.getKey}); the **first occurrence**
 * of a key wins for the item's own fields (e.g. `text`, `bookId`), and
 * `score`/`rrfScore`/`sources`/`ranks` are computed from the union of
 * appearances.
 *
 * The function does not mutate any input list.
 *
 * @param lists    Ranked lists (best-first). Empty arrays are skipped.
 * @param options  See {@link RrfOptions}.
 */
export function reciprocalRankFusion<T>(
    lists: ReadonlyArray<ReadonlyArray<T>>,
    options?: RrfOptions,
): Array<RrfFusedItem<T>> {
    const k = options?.k ?? DEFAULT_RRF_K;
    return fuseInternal(
        lists.map((items, idx) => ({
            name: `list_${idx}`,
            weight: 1,
            items,
        })),
        k,
        options?.getKey,
    );
}

/**
 * Combine N **weighted** ranked lists into a single ranking. Behaves like
 * {@link reciprocalRankFusion} but multiplies each list's contribution by its
 * `weight`. Useful when one signal (e.g. semantic) should outrank another
 * (e.g. keyword) for the same query.
 *
 * @example
 * weightedRRF([
 *   { name: "keyword",  weight: 1.0, items: keywordHits  },
 *   { name: "semantic", weight: 1.5, items: semanticHits },
 * ], { k: 60, getKey: (h) => h.chunkId })
 */
export function weightedRRF<T>(
    lists: ReadonlyArray<WeightedRrfList<T>>,
    options?: RrfOptions,
): Array<RrfFusedItem<T>> {
    const k = options?.k ?? DEFAULT_RRF_K;
    return fuseInternal(lists, k, options?.getKey);
}

/* ------------------------------------------------------------------ *
 *  Score normalization & filtering
 * ------------------------------------------------------------------ */

/**
 * Min-max normalize the `score` field of an array into the `[0, 1]` range.
 *
 * - If the input is empty, returns `[]`.
 * - If every score is identical (max == min), the result is filled with `1`
 *   so the items remain ordered (we can't recover a useful signal from a
 *   constant score, so giving them all 1 is the least-surprising choice).
 *
 * The function returns a new array; the input is not mutated.
 */
export function normalizeScores<T extends { score: number }>(items: ReadonlyArray<T>): T[] {
    if (items.length === 0) return [];
    let lo = Infinity;
    let hi = -Infinity;
    for (const it of items) {
        if (it.score < lo) lo = it.score;
        if (it.score > hi) hi = it.score;
    }
    if (hi === lo) {
        return items.map((it) => ({ ...it, score: 1 }));
    }
    const range = hi - lo;
    return items.map((it) => ({ ...it, score: (it.score - lo) / range }));
}

/**
 * Drop items whose `score` is strictly below `minScore`. Returns a new array;
 * the input is not mutated. Useful after RRF to filter out low-confidence hits
 * while still keeping the order.
 */
export function applyScoreThreshold<T extends { score: number }>(
    items: ReadonlyArray<T>,
    minScore: number,
): T[] {
    return items.filter((it) => it.score >= minScore);
}

/**
 * Deduplicate items by an explicit `id` field, keeping the FIRST occurrence
 * (so the original ordering is preserved). Returns a new array; the input is
 * not mutated. If the items don't have an `id` field, supply `getKey` to
 * choose a different stable key.
 */
export function dedupeById<T>(
    items: ReadonlyArray<T>,
    getKey: (item: T) => string | undefined = (it) => (it as { id?: string }).id,
): T[] {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const it of items) {
        const k = getKey(it);
        if (k == null) continue;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(it);
    }
    return out;
}

/* ------------------------------------------------------------------ *
 *  Defaults
 * ------------------------------------------------------------------ */

/**
 * Default `k` for RRF. Value 60 is from the original paper (Cormack et al.,
 * 2009) and is the most widely-used value in production retrieval systems.
 */
export const DEFAULT_RRF_K = 60;

/* ------------------------------------------------------------------ *
 *  Internal helpers
 * ------------------------------------------------------------------ */

/**
 * Shared RRF kernel. Accepts either equal-weight lists (from
 * {@link reciprocalRankFusion}) or weighted lists (from {@link weightedRRF}).
 * Items are merged across lists by their key; the first occurrence wins for
 * the item's own fields; score/sources/ranks are accumulated from every list
 * the item appears in.
 */
function fuseInternal<T>(
    lists: ReadonlyArray<WeightedRrfList<T>>,
    k: number,
    getKeyOverride?: (item: unknown) => string | undefined,
): Array<RrfFusedItem<T>> {
    if (k <= 0) throw new Error(`RRF constant k must be > 0, got ${k}`);

    const getKey: (item: unknown) => string | undefined =
        getKeyOverride ?? ((it) => (it as { id?: string }).id);

    type Acc = {
        base: T;
        sources: string[];
        ranks: number[];
        weights: number[];
        score: number;
    };

    const acc = new Map<string, Acc>();

    for (const list of lists) {
        const { name, weight, items } = list;
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const key = getKey(item);
            if (key == null) continue; // skip items without a stable key
            const rank = i + 1; // 1-based
            const contribution = weight / (k + rank);
            const existing = acc.get(key);
            if (existing) {
                existing.sources.push(name);
                existing.ranks.push(rank);
                existing.weights.push(weight);
                existing.score += contribution;
            } else {
                acc.set(key, {
                    base: item,
                    sources: [name],
                    ranks: [rank],
                    weights: [weight],
                    score: contribution,
                });
            }
        }
    }

    const fused: Array<RrfFusedItem<T>> = [];
    for (const { base, sources, ranks, weights, score } of acc.values()) {
        fused.push({
            ...base,
            score,
            rrfScore: score,
            sources,
            ranks,
            weights,
        });
    }
    fused.sort((a, b) => b.score - a.score);
    return fused;
}
