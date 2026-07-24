import {
    pgTable,
    text,
    integer,
    timestamp,
    boolean,
    jsonb,
    primaryKey,
    varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * PRODUCTION schema — PostgreSQL via Drizzle. Mirrors the Firestore collection
 * layout so the same admin tool runs against Postgres in production and SQLite
 * locally. drizzle-kit pushes this file for production migrations.
 */
const now = sql`now()`;

export const books = pgTable("books", {
    id: text("id").primaryKey(),
    countryId: varchar("country_id", { length: 32 }).notNull(),
    gradeId: varchar("grade_id", { length: 32 }).notNull(),
    subjectId: varchar("subject_id", { length: 32 }).notNull(),
    title: text("title").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("processing"),
    version: integer("version").notNull().default(1),
    embeddingVersion: varchar("embedding_version", { length: 16 }).notNull().default("v1"),
    errorSummary: text("error_summary"),
    reviewerId: text("reviewer_id"),
    stats: jsonb("stats").$type<Record<string, number | string>>().notNull().default({}),
    findings: jsonb("findings").$type<Array<Record<string, unknown>>>().notNull().default([]),
    rawSource: text("raw_source"),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
});

export const bookVersions = pgTable("book_versions", {
    versionId: text("version_id").primaryKey(),
    bookId: text("book_id").notNull(),
    version: integer("version").notNull(),
    isActive: boolean("is_active").notNull().default(false),
    approvedBy: text("approved_by"),
    chunkCount: integer("chunk_count").notNull().default(0),
    nodeCount: integer("node_count").notNull().default(0),
    embeddingVersion: varchar("embedding_version", { length: 16 }).notNull().default("v1"),
    createdAt: timestamp("created_at").notNull().default(now),
});

export const nodes = pgTable("nodes", {
    id: text("id").primaryKey(),
    bookId: text("book_id").notNull(),
    version: integer("version").notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    title: text("title").notNull(),
    content: text("content").notNull().default(""),
    rawBefore: text("raw_before").notNull().default(""),
    pageNumber: integer("page_number"),
    order: integer("order").notNull().default(0),
    parentId: text("parent_id"),
    path: text("path").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    sourceLineStart: integer("source_line_start"),
    sourceLineEnd: integer("source_line_end"),
    isSplit: boolean("is_split").notNull().default(false),
    splitIndex: integer("split_index").notNull().default(0),
    needsReEmbedding: boolean("needs_re_embedding").notNull().default(false),
    embeddingVersion: varchar("embedding_version", { length: 16 }).notNull().default("v1"),
    contextualSummary: text("contextual_summary"),
    /**
     * Normalized searchable text (title + content) for full-text search. Populated
     * at write time via buildNodeSearchText() so diacritics/Arabic letter variants
     * match at query time. Indexed by a GIN expression index on
     * to_tsvector('simple', search_text) — see schema-migration route.
     */
    searchText: text("search_text").notNull().default(""),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
});

export const chunks = pgTable("chunks", {
    chunkId: text("chunk_id").primaryKey(),
    bookId: text("book_id").notNull(),
    version: integer("version").notNull(),
    text: text("text").notNull(),
    fullText: text("full_text").notNull().default(""),
    contextualSummary: text("contextual_summary").notNull(),
    embedding: jsonb("embedding").$type<number[]>(),
    embeddingVersion: varchar("embedding_version", { length: 16 }).notNull().default("v1"),
    taskTypeUsed: varchar("task_type_used", { length: 32 }).notNull().default("RETRIEVAL_DOCUMENT"),
    countryId: varchar("country_id", { length: 32 }).notNull(),
    gradeId: varchar("grade_id", { length: 32 }).notNull(),
    subjectId: varchar("subject_id", { length: 32 }).notNull(),
    unitId: text("unit_id").notNull(),
    lessonId: text("lesson_id").notNull(),
    sectionType: varchar("section_type", { length: 32 }).notNull(),
    pageNumber: integer("page_number"),
    sourceNodeId: text("source_node_id").notNull(),
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    tokenCount: integer("token_count").notNull().default(0),
    contentHash: varchar("content_hash", { length: 64 }).notNull(),
    needsReEmbedding: boolean("needs_re_embedding").notNull().default(false),
    /**
     * Normalized searchable text (text + contextual_summary + keywords) for
     * full-text search. Populated at write time via buildChunkSearchText() so
     * diacritics/Arabic letter variants match at query time. Indexed by a GIN
     * expression index on to_tsvector('simple', search_text).
     */
    searchText: text("search_text").notNull().default(""),
    createdAt: timestamp("created_at").notNull().default(now),
});

export const stageResults = pgTable("stage_results", {
    id: text("id").primaryKey().default(sql`gen_random_uuid()`),
    bookId: text("book_id").notNull(),
    stage: varchar("stage", { length: 32 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    itemsProcessed: integer("items_processed").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    message: text("message"),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    errors: jsonb("errors").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().default(now),
});

export const auditLogs = pgTable("audit_logs", {
    id: text("id").primaryKey().default(sql`gen_random_uuid()`),
    bookId: text("book_id").notNull(),
    reviewerId: text("reviewer_id").notNull(),
    action: varchar("action", { length: 64 }).notNull(),
    nodeId: text("node_id"),
    diff: jsonb("diff").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().default(now),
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

export const processingJobs = pgTable("processing_jobs", {
    id: text("id").primaryKey().default(sql`gen_random_uuid()`),
    bookId: text("book_id").notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    status: varchar("status", { length: 32 }).notNull().default("queued"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb("result").$type<Record<string, unknown>>().notNull().default({}),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
});

export const referenceQuestions = pgTable(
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
export const appSettings = pgTable("app_settings", {
    key: text("key").primaryKey(),
    value: text("value").notNull(),
    updatedAt: timestamp("updated_at").notNull().default(now),
});

/* -------------------------------------------------------------------- *
 *  Question Bank (Phase 9) — bank of ministerial questions stored as a
 *  parallel dataset alongside `books`. Each subject has multiple sections
 *  (units), and each section holds a flat list of questions with options,
 *  correct answer, explanation, difficulty, year/term, and tags.
 * -------------------------------------------------------------------- */
export const questionBankSubjects = pgTable("question_bank_subjects", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: varchar("code", { length: 32 }).notNull(),
    countryId: varchar("country_id", { length: 32 }).notNull().default("ye"),
    gradeId: varchar("grade_id", { length: 32 }).notNull().default("g12_sc"),
    totalQuestionsCount: integer("total_questions_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
});

export const questionBankSections = pgTable("question_bank_sections", {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    title: text("title").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
    questionsCount: integer("questions_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().default(now),
});

export const questionBankQuestions = pgTable("question_bank_questions", {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    sectionId: text("section_id").notNull(),
    questionText: text("question_text").notNull(),
    optionsJson: jsonb("options_json").$type<string[]>().notNull().default([]),
    correctOptionIndex: integer("correct_option_index").notNull().default(0),
    explanation: text("explanation").notNull().default(""),
    difficulty: varchar("difficulty", { length: 16 }).notNull().default("MEDIUM"),
    year: integer("year"),
    termName: text("term_name").notNull().default(""),
    isMinisterial: boolean("is_ministerial").notNull().default(false),
    tags: text("tags").notNull().default(""),
    createdAt: timestamp("created_at").notNull().default(now),
});

export interface QuestionBankStats {
    totalSubjects: number;
    totalSections: number;
    totalQuestions: number;
    byDifficulty: Record<string, number>;
    byYear: Record<string, number>;
}