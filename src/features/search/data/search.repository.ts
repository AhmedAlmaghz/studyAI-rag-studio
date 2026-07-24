import type { StorageRepository } from "@/shared/storage/types";
import type { SearchFilters } from "../core/types";
import type { SearchHit, NodeSearchHit } from "@/shared/storage/types";

export class SearchRepository {
    constructor(private readonly repository: StorageRepository) { }
    keywordSearch(query: string, filters: SearchFilters, limit?: number): Promise<SearchHit[]> { return this.repository.searchKeyword(query, filters, limit); }
    semanticSearch(embedding: number[], filters: SearchFilters, limit?: number): Promise<SearchHit[]> { return this.repository.semanticSearch(embedding, filters, limit); }
    nodeSearch(query: string, filters: SearchFilters, limit?: number): Promise<NodeSearchHit[]> { return this.repository.searchNodes(query, filters, limit); }
    getBooksByIds(ids: string[]) { return this.repository.getBooksByIds(ids); }
    getBook(id: string) { return this.repository.getBook(id); }
}
