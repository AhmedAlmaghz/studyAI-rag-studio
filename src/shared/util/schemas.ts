import { z } from "zod";
import {
    NODE_TYPES,
    SECTION_TYPES,
    BOOK_STATUSES,
    STAGE_NAMES,
    type NodeType,
    type SectionType,
    type BookStatus,
    type StageName,
} from "@/shared/util/domain";
import { EMBEDDING_DIMENSIONS, EMBEDDING_SCHEMA_VERSION } from "@/core/config/embedding.config";

/* ------------------------- shared primitives ------------------------- */
const nonEmpty = z.string().trim().min(1);
const slug = z
    .string()
    .regex(/^[a-z0-9_-]+$/i, "slug must be alphanumeric/hyphen/underscore");

const embeddingVector = z
    .array(z.number().finite())
    .length(
        EMBEDDING_DIMENSIONS,
        `embedding MUST be exactly ${EMBEDDING_DIMENSIONS} dimensions`,
    );

/* -------------------------------------------------------------------- *
 *  DELIVERABLE #3 — Zod schemas for the two parallel representations.
 * -------------------------------------------------------------------- */

/* 1) STRUCTURAL CONTENT TREE NODE */
export const ContentNodeSchema = z.object({
    id: z.string().uuid(),
    type: z.enum(NODE_TYPES as unknown as [NodeType, ...NodeType[]]),
    title: nonEmpty.max(500),
    content: z.string().default(""),
    pageNumber: z.number().int().nonnegative().nullable().default(null),
    order: z.number().int().nonnegative(),
    parentId: z.string().uuid().nullable().default(null),
    /** Canonical path e.g. "sa/g6/math/u1/l2". */
    path: z.string().min(1),
    tags: z.array(nonEmpty).default([]),
    /** Line range back to the source Markdown (for before/after diff). */
    /** Original markdown for this section (drives the before/after review view). */
    rawBefore: z.string().default(""),
    /** Short contextual summary (Stage B LLM output) describing the node's place. */
    contextualSummary: z.string().optional(),
    sourceLineStart: z.number().int().nonnegative().nullable().default(null),
    sourceLineEnd: z.number().int().nonnegative().nullable().default(null),
    isSplit: z.boolean().default(false),
    splitIndex: z.number().int().nonnegative().default(0),
    needsReEmbedding: z.boolean().default(false),
    embeddingVersion: z.literal(EMBEDDING_SCHEMA_VERSION),
    createdAt: z.string(),
    updatedAt: z.string(),
    version: z.number().int().positive(),
});
export type ContentNode = z.infer<typeof ContentNodeSchema>;

/* 2) RETRIEVAL CHUNK */
export const RetrievalChunkSchema = z.object({
    chunkId: z.string().uuid(),
    text: nonEmpty,
    contextualSummary: nonEmpty.max(400),
    embedding: embeddingVector,
    embeddingVersion: z.literal(EMBEDDING_SCHEMA_VERSION),
    taskTypeUsed: z.literal("RETRIEVAL_DOCUMENT"),
    countryId: slug,
    gradeId: slug,
    bookId: z.string(),
    subjectId: slug,
    unitId: z.string(),
    lessonId: z.string(),
    sectionType: z.enum(SECTION_TYPES as unknown as [SectionType, ...SectionType[]]),
    pageNumber: z.number().int().nonnegative().nullable().default(null),
    sourceNodeId: z.string().uuid(),
    keywords: z.array(nonEmpty).default([]),
    tokenCount: z.number().int().nonnegative(),
    contentHash: z.string().length(64), // SHA-256 hex
    fullText: z.string().default(""),
    createdAt: z.string(),
    version: z.number().int().positive(),
});
export type RetrievalChunk = z.infer<typeof RetrievalChunkSchema>;

/* --------------------------- book / pipeline --------------------------- */
export const BookStatsSchema = z.object({
    nodeCount: z.number().int().nonnegative().default(0),
    chunkCount: z.number().int().nonnegative().default(0),
    avgChunkLength: z.number().nonnegative().default(0),
    warningCount: z.number().int().nonnegative().default(0),
    embeddingTokens: z.number().int().nonnegative().default(0),
    embeddingVersion: z.literal(EMBEDDING_SCHEMA_VERSION),
});
export type BookStats = z.infer<typeof BookStatsSchema>;

export const BookVersionSchema = z.object({
    versionId: z.string(),
    bookId: z.string(),
    version: z.number().int().positive(),
    isActive: z.boolean(),
    approvedBy: z.string().nullable(),
    createdAt: z.string(),
    chunkCount: z.number().int().nonnegative(),
    nodeCount: z.number().int().nonnegative(),
    embeddingVersion: z.literal(EMBEDDING_SCHEMA_VERSION),
});
export type BookVersion = z.infer<typeof BookVersionSchema>;

export const BookSchema = z.object({
    id: z.string(),
    countryId: slug,
    gradeId: slug,
    subjectId: slug,
    title: nonEmpty,
    status: z.enum(BOOK_STATUSES as unknown as [BookStatus, ...BookStatus[]]),
    version: z.number().int().positive().default(1),
    embeddingVersion: z.literal(EMBEDDING_SCHEMA_VERSION),
    errorSummary: z.string().nullable().default(null),
    stats: BookStatsSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const StageResultSchema = z.object({
    stage: z.enum(STAGE_NAMES as unknown as [StageName, ...StageName[]]),
    status: z.enum(["ok", "skipped", "failed", "warning", "running"]),
    itemsProcessed: z.number().int().nonnegative().default(0),
    durationMs: z.number().int().nonnegative().default(0),
    message: z.string().optional(),
    warnings: z.array(z.string()).default([]),
    errors: z.array(z.string()).default([]),
});
export type StageResult = z.infer<typeof StageResultSchema>;

export const ValidationFindingSchema = z.object({
    level: z.enum(["error", "warning"]),
    code: z.string(),
    message: z.string(),
    nodeId: z.string().optional(),
    chunkId: z.string().optional(),
});
export type ValidationFinding = z.infer<typeof ValidationFindingSchema>;