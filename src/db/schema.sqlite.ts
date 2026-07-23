import {
  sqliteTable,
  text,
  integer,
  primaryKey,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

/**
 * LOCAL DEVELOPMENT schema — SQLite (libsql) via Drizzle. Structurally identical
 * to schema.pg.ts but using SQLite column types/defaults. The runtime resolver
 * (schema.ts) picks this file when DIALECT=sqlite.
 */
const now = sql`(unixepoch())`;
const uuid = sql`(lower(hex(randomblob(16))))`;

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  countryId: text("country_id").notNull(),
  gradeId: text("grade_id").notNull(),
  subjectId: text("subject_id").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("processing"),
  version: integer("version").notNull().default(1),
  embeddingVersion: text("embedding_version").notNull().default("v1"),
  errorSummary: text("error_summary"),
  reviewerId: text("reviewer_id"),
  stats: text("stats", { mode: "json" })
    .$type<Record<string, number | string>>()
    .notNull()
    .default({}),
  findings: text("findings", { mode: "json" })
    .$type<Array<Record<string, unknown>>>()
    .notNull()
    .default([]),
  rawSource: text("raw_source"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(now),
});

export const bookVersions = sqliteTable("book_versions", {
  versionId: text("version_id").primaryKey(),
  bookId: text("book_id").notNull(),
  version: integer("version").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
  approvedBy: text("approved_by"),
  chunkCount: integer("chunk_count").notNull().default(0),
  nodeCount: integer("node_count").notNull().default(0),
  embeddingVersion: text("embedding_version").notNull().default("v1"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});

export const nodes = sqliteTable("nodes", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  version: integer("version").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  rawBefore: text("raw_before").notNull().default(""),
  pageNumber: integer("page_number"),
  order: integer("order").notNull().default(0),
  parentId: text("parent_id"),
  path: text("path").notNull(),
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
  sourceLineStart: integer("source_line_start"),
  sourceLineEnd: integer("source_line_end"),
  isSplit: integer("is_split", { mode: "boolean" }).notNull().default(false),
  splitIndex: integer("split_index").notNull().default(0),
  needsReEmbedding: integer("needs_re_embedding", { mode: "boolean" }).notNull().default(false),
  embeddingVersion: text("embedding_version").notNull().default("v1"),
  contextualSummary: text("contextual_summary"),
  /**
   * Normalized searchable text (title + content) for full-text search. Populated
   * at write time via buildNodeSearchText(); mirrored into the nodes_fts FTS5
   * virtual table for MATCH + bm25() ranking.
   */
  searchText: text("search_text").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(now),
});

export const chunks = sqliteTable("chunks", {
  chunkId: text("chunk_id").primaryKey(),
  bookId: text("book_id").notNull(),
  version: integer("version").notNull(),
  text: text("text").notNull(),
  fullText: text("full_text").notNull().default(""),
  contextualSummary: text("contextual_summary").notNull(),
  embedding: text("embedding", { mode: "json" }).$type<number[]>(),
  embeddingVersion: text("embedding_version").notNull().default("v1"),
  taskTypeUsed: text("task_type_used").notNull().default("RETRIEVAL_DOCUMENT"),
  countryId: text("country_id").notNull(),
  gradeId: text("grade_id").notNull(),
  subjectId: text("subject_id").notNull(),
  unitId: text("unit_id").notNull(),
  lessonId: text("lesson_id").notNull(),
  sectionType: text("section_type").notNull(),
  pageNumber: integer("page_number"),
  sourceNodeId: text("source_node_id").notNull(),
  keywords: text("keywords", { mode: "json" }).$type<string[]>().notNull().default([]),
  tokenCount: integer("token_count").notNull().default(0),
  contentHash: text("content_hash").notNull(),
  needsReEmbedding: integer("needs_re_embedding", { mode: "boolean" }).notNull().default(false),
  /**
   * Normalized searchable text (text + contextual_summary + keywords) for
   * full-text search. Populated at write time via buildChunkSearchText();
   * mirrored into the chunks_fts FTS5 virtual table for MATCH + bm25() ranking.
   */
  searchText: text("search_text").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});

export const stageResults = sqliteTable("stage_results", {
  id: text("id").primaryKey().default(uuid),
  bookId: text("book_id").notNull(),
  stage: text("stage").notNull(),
  status: text("status").notNull(),
  itemsProcessed: integer("items_processed").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  message: text("message"),
  warnings: text("warnings", { mode: "json" }).$type<string[]>().notNull().default([]),
  errors: text("errors", { mode: "json" }).$type<string[]>().notNull().default([]),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey().default(uuid),
  bookId: text("book_id").notNull(),
  reviewerId: text("reviewer_id").notNull(),
  action: text("action").notNull(),
  nodeId: text("node_id"),
  diff: text("diff", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});

export interface ProcessingJob {
  id: string;
  bookId: string;
  type: string;
  status: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export const processingJobs = sqliteTable("processing_jobs", {
  id: text("id").primaryKey().default(uuid),
  bookId: text("book_id").notNull(),
  type: text("type").notNull(),
  status: text("status").notNull().default("queued"),
  payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  result: text("result", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(now),
});

export const referenceQuestions = sqliteTable(
  "reference_questions",
  {
    bookId: text("book_id").notNull(),
    index: integer("index").notNull(),
    question: text("question").notNull(),
    expectedPath: text("expected_path"),
  },
  (t) => ({ pk: primaryKey({ columns: [t.bookId, t.index] }) }),
);

/** Admin configuration (active backend, Firebase service account, etc.). */
export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(now),
});

/* -------------------------------------------------------------------- *
 *  Question Bank (Phase 9) — see schema.pg.ts for the full design notes.
 * -------------------------------------------------------------------- */
export const questionBankSubjects = sqliteTable("question_bank_subjects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  countryId: text("country_id").notNull().default("ye"),
  gradeId: text("grade_id").notNull().default("g12_sc"),
  totalQuestionsCount: integer("total_questions_count").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(now),
});

export const questionBankSections = sqliteTable("question_bank_sections", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  title: text("title").notNull(),
  orderIndex: integer("order_index").notNull().default(0),
  questionsCount: integer("questions_count").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});

export const questionBankQuestions = sqliteTable("question_bank_questions", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  sectionId: text("section_id").notNull(),
  questionText: text("question_text").notNull(),
  optionsJson: text("options_json", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default([]),
  correctOptionIndex: integer("correct_option_index").notNull().default(0),
  explanation: text("explanation").notNull().default(""),
  difficulty: text("difficulty").notNull().default("MEDIUM"),
  year: integer("year"),
  termName: text("term_name").notNull().default(""),
  isMinisterial: integer("is_ministerial", { mode: "boolean" }).notNull().default(false),
  tags: text("tags").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(now),
});
