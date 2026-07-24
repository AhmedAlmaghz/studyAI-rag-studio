# Search (البحث)

> Hybrid retrieval over indexed curriculum content — keyword, semantic, and weighted-RRF fusion.

## Responsibility

The search feature answers free-text queries against the indexed curriculum corpus. It supports three retrieval modes with graceful degradation:

- **keyword** — instant FTS5 (SQLite) / tsvector (Postgres) / Firestore-native search across `chunks` and `nodes`.
- **semantic** — meaning-based retrieval via `embedQuery` + `repo.semanticSearch`.
- **hybrid** (default when AI is live) — runs BOTH keyword and semantic in parallel and merges the two ranked lists using **weighted Reciprocal Rank Fusion** (RRF, Cormack et al. 2009). When AI is in mock mode the orchestrator transparently downgrades to keyword so the UI always returns something.

Both keyword and hybrid funnel their `chunks` + `nodes` results through the same `weightedRRF` kernel so the result shape, ordering, and thresholding are identical regardless of which mode the caller picked.

Snippet generation and match-position extraction are computed at the API boundary so the UI can render highlights without re-tokenizing.

## Public Interfaces

The feature exposes a single service contract in [`core/search.interface.ts`](./core/search.interface.ts):

```typescript
export interface ISearchService {
  search(params: SearchParams): Promise<SearchResult>;
  embedQuery(query: string): Promise<number[]>;
  getMode(): SearchMode;
}
```

Cross-feature callers (e.g. `qa` for retrieval evaluation) import **only** this interface, never the concrete `SearchService`.

## Module Layout

| Path | Layer | Responsibility |
|------|-------|----------------|
| [`core/types.ts`](./core/types.ts) | Core | `SearchMode`, `SearchHit`, `NodeSearchHit`, `SearchParams`, `SearchResult`, `SearchStats`, `SearchFilters`. |
| [`core/search.interface.ts`](./core/search.interface.ts) | Core | `ISearchService` contract. |
| [`data/search.repository.ts`](./data/search.repository.ts) | Data | Thin wrapper over the `StorageRepository` for `searchKeyword` / `semanticSearch` / `searchNodes` / `getBooksByIds` / `getBook`. |
| [`domain/search.service.ts`](./domain/search.service.ts) | Domain | Orchestrator: mode resolution, parallel retrieval, RRF fusion, snippet+title enrichment. |
| [`ui/search-page.tsx`](./ui/search-page.tsx) | UI | Client page with debounced instant search, mode toggle, filter chips, stats panel, history. |
| [`ui/components/*`](./ui/components/) | UI | Result cards, mode toggle, filter chips, stats panel, history helpers, loading skeleton, empty states, highlight helpers. |
| [`api/search.route.ts`](./api/search.route.ts) | API | `GET` handler for `/api/search` (and back-compat aliases for the legacy `chunkHits`/`nodeHits`/`tookMs` fields). |
| [`manifest.ts`](./manifest.ts) | Registration | Feature id, flag, routes, DI registration of `ISearchService`. |

## Dependencies

- `@/shared/storage` — `getRepository()` (active backend), `StorageRepository` (search methods).
- `@/shared/ai` — `embedQuery` (query-side embedding) and `aiMode()` (live vs mock detection).
- `@/shared/ai/ai-client` — `AiClient` / `createAiClient()` for DI injection.
- `@/shared/ui/arabic-text` — `extractSnippet`, `extractKeywords` for highlighting and query-term extraction.
- `@/shared/util/ranking` — `weightedRRF`, `applyScoreThreshold` for fusion and post-fusion filtering.
- `@/shared/db` — `books` table (used for batched title lookups on the local SQL backends).
- `@/core/config/embedding.config` — `EMBEDDING_DIMENSIONS` (kept referenced for contract clarity).

No dependency on any other feature.

## Feature Flag

- **Id:** `search`
- **Env var:** `FEATURE_SEARCH`
- **Default state:** `enabled`
- **When disabled:** `/search` shows a disabled placeholder; `/api/search` returns 503.
- **Resolution order:** env (`FEATURE_SEARCH`) → runtime DB override → manifest default.

## How to Use

### Programmatic search

```typescript
import { container, TOKENS } from "@/core";
import type { ISearchService } from "@/features/search/core/search.interface";

const search = container.resolve<ISearchService>(TOKENS.ISearchService);
const res = await search.search({
  query: "الجمع",
  mode: "hybrid",          // optional — defaults to "hybrid" when AI is live
  filters: { gradeId: "g6" },
  limit: 20,
  minScore: 0,             // optional RRF score threshold
});
// res.chunks / res.nodes (each with snippet + matchPositions + bookTitle)
// res.modeUsed — what actually ran (may differ from requested if AI was mock)
// res.fellBack — true if hybrid → keyword fallback was used
```

### HTTP

```text
GET /api/search?q=الجمع&mode=hybrid&grade=g6&limit=20&minScore=0&verbose=true
```

Response shape (excerpt):

```json
{
  "chunks": [{ "chunkId": "...", "text": "...", "snippet": "...", "matchPositions": [42], "bookTitle": "الرياضيات 6", "score": 0.018, "rrfScore": 0.018 }],
  "nodes":  [{ "nodeId": "...", "title": "...", "content": "...", "snippet": "...", "bookTitle": "..." }],
  "mode": "hybrid",
  "modeUsed": "hybrid",
  "total": 12,
  "searchTimeMs": 41,
  "tookMs": 41,
  "fellBack": false
}
```

The response also keeps back-compat aliases `chunkHits`/`nodeHits` for old clients.

## Tuning

The orchestrator exposes a single tuning object — [`SEARCH_CONFIG`](./domain/search.service.ts):

| Field | Default | Effect |
|-------|---------|--------|
| `DEFAULT_MODE` | `"hybrid"` | Mode used when caller passes nothing. |
| `KEYWORD_WEIGHT` | `1.0` | Weight of keyword stream in RRF. |
| `SEMANTIC_WEIGHT` | `1.5` | Weight of semantic stream in RRF. |
| `RRF_K` | `60` | RRF smoothing constant (Cormack et al., 2009). |
| `DEFAULT_LIMIT` | `40` | Hits returned to the UI by default. |
| `MAX_CANDIDATES_FOR_FUSION` | `100` | Candidates pulled per signal before fusion. |
| `MIN_SCORE_DEFAULT` | `0` | Default RRF score threshold. |
| `SNIPPET_CONTEXT_CHARS` | `150` | Snippet window around first match. |

## Maintenance

- The `SearchRepository` is a thin wrapper over the `StorageRepository` — do not add business logic there. If a new backend is added, expose the new search method on `StorageRepository` and re-`delegate` it.
- Snippet/highlight logic lives in `search.service.ts` (or `@/shared/ui/arabic-text.ts` for primitives). Do not duplicate it in API routes.
- Title lookups are batched through `repo.getBooksByIds` (single round-trip) with a per-id fallback. The per-request module-level `Map` is cleared at the top of every `search()` call.
- The orchestrator always **falls back to keyword** when the AI is mocked or when `embedQuery` throws — never to a hard error.

## Development

- Add new search strategies (e.g. re-rankers, filters) to `SearchService` and expose them through `ISearchService`.
- New DTOs (e.g. `NodeSearchHit` with extra fields) go into `core/types.ts`.
- Keep the API route thin — it only translates HTTP params into `SearchParams` and the `GroupedResults` shape into the JSON response. All real work happens in `SearchService`.

## Enable / Disable

```bash
# disable
FEATURE_SEARCH=disabled
# maintenance (read-only — read paths still work, writes blocked)
FEATURE_SEARCH=maintenance
# enabled (default)
FEATURE_SEARCH=enabled
```

When disabled, the DI container does not register `ISearchService`. Callers that use `container.tryResolve<ISearchService>(TOKENS.ISearchService)` receive `null` and degrade gracefully (the QA panel, for instance, hides retrieval scores).
