import type {
  ContentNode,
  RetrievalChunk,
  StageResult,
  ValidationFinding,
  BookStats,
  BookVersion,
} from "@/shared/util/schemas";

/** A retrieval chunk without its (large) vector — used for UI lists & drift scan. */
export type LiteChunk = Omit<RetrievalChunk, "embedding"> & { hasEmbedding: boolean };

export interface BookDTO {
  id: string;
  countryId: string;
  gradeId: string;
  subjectId: string;
  title: string;
  status: string;
  version: number;
  embeddingVersion: string;
  errorSummary: string | null;
  reviewerId: string | null;
  stats: BookStats;
  findings: ValidationFinding[];
  rawSource: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveInput {
  book: BookDTO;
  nodes: ContentNode[];
  chunks: RetrievalChunk[];
  stages: StageResult[];
  findings: ValidationFinding[];
  /** Mark this book's version row active (i.e. on publish). */
  setActive?: boolean;
}

export interface AuditEntry {
  id: string;
  bookId: string;
  reviewerId: string;
  action: string;
  nodeId: string | null;
  diff: Record<string, unknown>;
  createdAt: string;
}

export interface DriftRow {
  bookId: string;
  chunkId: string;
  reason: string;
  level: "error" | "warning";
}

/* ----------------------------- Search ----------------------------- */
export interface SearchFilters {
  countryId?: string;
  gradeId?: string;
  subjectId?: string;
  sectionType?: string;
  bookId?: string;
}

export interface SearchHit {
  chunkId: string;
  bookId: string;
  text: string;
  contextualSummary: string;
  keywords: string[];
  sectionType: string;
  pageNumber: number | null;
  countryId: string;
  gradeId: string;
  subjectId: string;
  score: number;
}

export interface NodeSearchHit {
  nodeId: string;
  bookId: string;
  title: string;
  content: string;
  type: string;
  path: string;
  pageNumber: number | null;
  score: number;
}

export interface GlobalStats {
  totalBooks: number;
  byStatus: Record<string, number>;
  totalChunks: number;
  totalNodes: number;
}

/**
 * Stats surfaced by the `/api/search` route in `verbose=true` mode. Phase 4
 * adds this shared shape so the SQL and Firestore backends report a
 * consistent set of counters — the UI can then render them in the same
 * debug panel regardless of which backend is active.
 */
export interface SemanticSearchStats {
  /** Rows the backend pulled before applying any in-memory post-filter. */
  totalCandidatesFetched: number;
  /** Rows that survived the pre-filter (bookId, country, grade, …). */
  totalAfterFilter: number;
  /** Rows that carried a full-dimension embedding usable for cosine. */
  totalWithEmbeddings: number;
  /** Rows that had a missing or wrong-dimension embedding. */
  emptyOrShortEmbeddings: number;
  /** Which path produced the results — "vector_index" (native) or "in_memory". */
  backend: "vector_index" | "in_memory";
}

/** Minimal book projection used by `getBooksByIds` (id + title only). */
export interface BookSummary {
  id: string;
  title: string;
}

/**
 * Optional repo capability: a batched book-by-id lookup. Phase 4 adds this so
 * `attachBookTitles` in search.ts can avoid an N+1 round-trip on Firestore
 * (where every per-id getBook is a separate gRPC call). The interface
 * declares it as required (returning a default impl) so the SQL backend
 * gains a single-query `SELECT id, title FROM books WHERE id = ANY(...)`
 * path with the same shape.
 */
export type GetBooksByIdsFn = (ids: string[]) => Promise<Map<string, BookSummary>>;

/**
 * Storage abstraction. The same interface is satisfied by a Firestore
 * implementation (Admin SDK, production) and a PostgreSQL implementation
 * (Drizzle, local/sandbox). The factory in index.ts selects the backend.
 */
export interface StorageRepository {
  saveProcessingResult(input: SaveInput): Promise<void>;
  getBook(id: string): Promise<BookDTO | null>;
  /** Batched book lookup (Phase 4) — avoids N+1 on Firestore. */
  getBooksByIds(ids: string[]): Promise<Map<string, BookSummary>>;
  listBooks(): Promise<BookDTO[]>;
  listStageResults(bookId: string): Promise<StageResult[]>;
  listNodes(bookId: string): Promise<ContentNode[]>;
  listChunks(bookId: string): Promise<LiteChunk[]>;
  listVersions(bookId: string): Promise<BookVersion[]>;
  listAuditLogs(bookId: string): Promise<AuditEntry[]>;
  updateNode(
    bookId: string,
    nodeId: string,
    patch: Partial<ContentNode>,
    reviewerId: string,
  ): Promise<void>;
  listPendingReembedChunks(bookId: string): Promise<LiteChunk[]>;
  updateChunkEmbedding(chunkId: string, embedding: number[], version: string): Promise<void>;
  deleteChunks(bookId: string, chunkIds: string[]): Promise<void>;
  updateBookStatus(
    bookId: string,
    patch: { findings?: ValidationFinding[]; status?: string; errorSummary?: string | null },
  ): Promise<void>;
  setActiveVersion(bookId: string, versionId: string, reviewerId: string): Promise<void>;
  appendAudit(entry: Omit<AuditEntry, "id" | "createdAt" | "nodeId"> & { nodeId?: string | null }): Promise<void>;
  driftScan(): Promise<DriftRow[]>;
  runRetentionCleanup(retentionDays?: number): Promise<{ removedVersions: number; removedChunks: number }>;
  /** Keyword/full-text search across chunks (backend-native where possible). */
  searchKeyword(query: string, filters: SearchFilters, limit?: number): Promise<SearchHit[]>;
  /** Keyword search across node titles/content (structural matches). */
  searchNodes(query: string, filters: SearchFilters, limit?: number): Promise<NodeSearchHit[]>;
  /** Semantic vector search. Firestore uses native findNearest; SQL does in-memory cosine. */
  semanticSearch(queryEmbedding: number[], filters: SearchFilters, limit?: number): Promise<SearchHit[]>;
  /** Same as `semanticSearch` but ALSO returns verbose stats. Optional — the
   *  default impl returns the same hits as `semanticSearch` plus a placeholder
   *  stats object. The Firestore repo overrides this with full counters. */
  semanticSearchWithStats?(
    queryEmbedding: number[],
    filters: SearchFilters,
    limit?: number,
  ): Promise<{ hits: SearchHit[]; stats: SemanticSearchStats }>;
  deleteBook(id: string): Promise<void>;
  backend(): "firestore" | "postgres" | "sqlite";
}