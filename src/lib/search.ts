/**
 * Re-export shim — `src/lib/search.ts` is now a thin delegate to the
 * `features/search` module. New code should import directly from
 * `@/features/search/...`; this shim is kept for backwards compatibility
 * during the migration.
 */
export {
  SearchService,
  SEARCH_CONFIG,
} from "@/features/search/domain/search.service";
export type {
  SearchMode,
  SearchHit,
  NodeSearchHit,
  SearchParams,
  SearchResult,
  SearchStats,
  SearchFilters,
  GroupedResults,
} from "@/features/search/core/types";
export type { ISearchService } from "@/features/search/core/search.interface";

// Compatibility helper: pre-DI style "search()" function. Internally builds
// a SearchService against the active backend and delegates.
import { getRepository } from "@/shared/storage";
import { SearchRepository } from "@/features/search/data/search.repository";
import { SearchService as _SearchService } from "@/features/search/domain/search.service";
import type { SearchParams, SearchResult } from "@/features/search/core/types";

export async function search(params: SearchParams): Promise<SearchResult> {
  const repo = new SearchRepository(getRepository());
  const svc = new _SearchService(repo);
  return svc.search(params);
}
