import { NextResponse } from "next/server";
import {
  search,
  type SearchMode,
  type GroupedResults,
} from "@/lib/search";
import { aiMode } from "@/lib/ai";

export const dynamic = "force-dynamic";

/**
 * Unified instant search. GET ?q=...&mode=keyword|semantic|hybrid plus filters.
 * Works across the active backend (SQLite/Postgres or Firestore Vector Search).
 *
 * Phase 3 additions:
 *  - `mode` now accepts "hybrid" (default when AI is live, otherwise "keyword").
 *  - `minScore` (optional) — drop fused results below this RRF score.
 *  - `verbose=true` — include a `stats` block with candidate counts for
 *    debugging the retrieval pipeline.
 *  - Response now includes `searchTimeMs` and `modeUsed`. The legacy
 *    `chunkHits` / `nodeHits` fields are also kept (as aliases of `chunks` /
 *    `nodes`) so existing clients that read only those fields keep working.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";

  // Mode resolution with back-compat: "hybrid" is the new default, but if
  // AI is in mock mode the orchestrator transparently downgrades to keyword.
  const rawMode = url.searchParams.get("mode");
  let mode: SearchMode;
  if (rawMode === "semantic" || rawMode === "hybrid" || rawMode === "keyword") {
    mode = rawMode;
  } else {
    mode = aiMode() === "live" ? "hybrid" : "keyword";
  }

  const limit = Math.min(
    Math.max(1, Number(url.searchParams.get("limit") ?? 40)),
    100,
  );

  // Optional minimum RRF score (post-fusion threshold). Default 0 = no filter.
  const minScoreRaw = url.searchParams.get("minScore");
  const minScore = minScoreRaw != null && minScoreRaw !== "" ? Number(minScoreRaw) : 0;

  // Verbose flag — when true, the response includes a `stats` block.
  const verbose = url.searchParams.get("verbose") === "true" || url.searchParams.get("verbose") === "1";

  const filters = {
    countryId: url.searchParams.get("country") || undefined,
    gradeId: url.searchParams.get("grade") || undefined,
    subjectId: url.searchParams.get("subject") || undefined,
    sectionType: url.searchParams.get("type") || undefined,
    bookId: url.searchParams.get("bookId") || undefined,
  };

  try {
    const res = await search({ query: q, mode, filters, limit, minScore });
    return NextResponse.json(buildResponse(res, verbose));
  } catch (e) {
    return NextResponse.json(
      {
        chunks: [],
        nodes: [],
        // Back-compat aliases for clients that still read the old field names.
        chunkHits: [],
        nodeHits: [],
        mode,
        modeUsed: mode,
        total: 0,
        searchTimeMs: 0,
        tookMs: 0,
        fellBack: false,
        error: e instanceof Error ? e.message : String(e),
      },
      { status: 500 },
    );
  }
}

/**
 * Build the JSON response. Adds:
 *  - `chunkHits` / `nodeHits` aliases of `chunks` / `nodes` (back-compat).
 *  - `tookMs` alias of `searchTimeMs` (the original UI field).
 *  - `stats` block when `verbose` is true.
 */
function buildResponse(res: GroupedResults, verbose: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {
    // New canonical names.
    chunks: res.chunks,
    nodes: res.nodes,
    // Back-compat aliases — old clients (including the current search page)
    // read these names. New clients can use `chunks`/`nodes`.
    chunkHits: res.chunks,
    nodeHits: res.nodes,
    mode: res.mode,
    modeUsed: res.modeUsed,
    total: res.total,
    searchTimeMs: res.searchTimeMs,
    tookMs: res.searchTimeMs,
    fellBack: res.fellBack,
  };
  if (verbose && res.stats) out.stats = res.stats;
  if (res.error) out.error = res.error;
  return out;
}
