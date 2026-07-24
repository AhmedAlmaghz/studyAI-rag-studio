import type { SearchHit as StorageSearchHit, NodeSearchHit as StorageNodeSearchHit, SearchFilters as StorageSearchFilters } from "@/shared/storage/types";

export type SearchMode = "keyword" | "semantic" | "hybrid";
export type SearchHit = StorageSearchHit & { snippet: string; matchPositions: number[]; bookTitle?: string; sources?: string[]; rrfScore?: number };
export type NodeSearchHit = StorageNodeSearchHit & { snippet: string; matchPositions: number[]; bookTitle?: string };
export type SearchFilters = StorageSearchFilters;
export interface SearchParams { query: string; mode?: SearchMode; filters?: SearchFilters; limit?: number; minScore?: number; }
export interface SearchStats { totalCandidatesFetched: number; totalAfterFilter: number; totalWithEmbeddings: number; emptyOrShortEmbeddings: number; backend?: "vector_index" | "in_memory"; }
export interface SearchResult { chunks: SearchHit[]; nodes: NodeSearchHit[]; mode: SearchMode; modeUsed: SearchMode; total: number; took_ms: number; searchTimeMs: number; fellBack: boolean; stats?: SearchStats; error?: string; }
export type GroupedResults = SearchResult & { chunkHits?: SearchHit[]; nodeHits?: NodeSearchHit[] };
