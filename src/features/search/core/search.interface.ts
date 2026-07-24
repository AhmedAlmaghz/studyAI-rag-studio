import type { SearchParams, SearchResult, SearchMode } from "./types";
export interface ISearchService {
    search(params: SearchParams): Promise<SearchResult>;
    embedQuery(query: string): Promise<number[]>;
    getMode(): SearchMode;
}
