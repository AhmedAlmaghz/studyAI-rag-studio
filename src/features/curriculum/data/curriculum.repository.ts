/**
 * Curriculum Import — Data layer.
 *
 * Encapsulates every Drizzle operation against the `books`, `nodes`, and
 * `chunks` tables performed by the simplified curriculum import. The service
 * layer delegates all persistence here.
 */
import { eq, and } from "drizzle-orm";
import { db } from "@/shared/db";
import { books, nodes, chunks } from "@/shared/db/schema";
import { uuid } from "@/shared/util/util";
import { EMBEDDING_SCHEMA_VERSION } from "@/core/config/embedding.config";
import type { ParsedCurriculum, CurriculumUploadResult } from "../core/types";

export interface SaveInput {
    fileName: string;
    raw: string;
    parsed: ParsedCurriculum;
    countryId: string;
    gradeId: string;
    bookId: string;
    unitId: string;
    unitTitle: string;
    unitOrder: number;
    subjectSlug: string;
    warnings: string[];
}

export class CurriculumRepository {
    /** Find an existing book matching (country, grade, subject, title). */
    async findExistingBook(input: {
        countryId: string;
        gradeId: string;
        subjectSlug: string;
        unitTitle: string;
    }) {
        return (
            await db
                .select()
                .from(books)
                .where(
                    and(
                        eq(books.countryId, input.countryId),
                        eq(books.gradeId, input.gradeId),
                        eq(books.subjectId, input.subjectSlug),
                        eq(books.title, input.unitTitle),
                    ),
                )
                .limit(1)
        )[0];
    }

    /** Insert a new book row for the imported unit. */
    async insertBook(input: SaveInput, newBookId: string): Promise<void> {
        const now = new Date();
        await db.insert(books).values({
            id: newBookId,
            countryId: input.countryId,
            gradeId: input.gradeId,
            subjectId: input.subjectSlug,
            title: input.unitTitle,
            status: "draft",
            version: 1,
            embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            errorSummary: null,
            reviewerId: null,
            stats: {
                nodeCount: input.parsed.lessons.length,
                chunkCount: 1,
                avgChunkLength: Math.round(input.raw.length / Math.max(1, input.parsed.lessons.length)),
                warningCount: input.warnings.length,
                embeddingTokens: 0,
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            },
            findings: input.warnings.map((w) => ({ level: "warning", code: "FRONTMATTER", message: w })),
            rawSource: `<!-- ${input.fileName} -->\n${input.raw}`,
            createdAt: now,
            updatedAt: now,
        });
    }

    /** Bump the version of an existing book for a re-import. */
    async bumpBook(existingBookId: string, input: SaveInput, bookVersion: number): Promise<void> {
        const now = new Date();
        await db
            .update(books)
            .set({
                status: "draft",
                version: bookVersion,
                updatedAt: now,
                stats: {
                    ...(input.parsed.lessons.length
                        ? {}
                        : ({} as Record<string, number | string>)),
                    nodeCount: input.parsed.lessons.length,
                    chunkCount: 1,
                    warningCount: input.warnings.length,
                },
            })
            .where(eq(books.id, existingBookId));
    }

    /** Replace all nodes for a book with the unit container + lesson nodes. */
    async replaceNodes(newBookId: string, input: SaveInput, bookVersion: number): Promise<void> {
        const now = new Date();
        const { parsed, countryId, gradeId, bookId, unitId, unitTitle, unitOrder } = input;

        const nodeRows = [
            {
                id: unitId,
                bookId: newBookId,
                version: bookVersion,
                type: "unit",
                title: unitTitle,
                content: parsed.lessons.map((l) => `# ${l.title}\n${l.rawMarkdown}`).join("\n\n"),
                rawBefore: input.raw,
                pageNumber: null,
                order: unitOrder,
                parentId: null,
                path: `${countryId}/${gradeId}/${bookId}/${unitId}`,
                tags: [],
                sourceLineStart: 1,
                sourceLineEnd: parsed.totalLines,
                isSplit: false,
                splitIndex: 0,
                needsReEmbedding: true,
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
                contextualSummary: unitTitle,
                searchText: `${unitTitle}\n${parsed.lessons.map((l) => l.title).join(" ")}`,
                createdAt: now,
                updatedAt: now,
            },
            ...parsed.lessons.map((l) => ({
                id: l.id,
                bookId: newBookId,
                version: bookVersion,
                type: "lesson",
                title: l.title,
                content: l.rawMarkdown,
                rawBefore: l.rawMarkdown,
                pageNumber: l.pageNumber,
                order: l.orderIndex,
                parentId: unitId,
                path: `${countryId}/${gradeId}/${bookId}/${unitId}/${l.id}`,
                tags: l.keywords,
                sourceLineStart: l.sourceLineStart,
                sourceLineEnd: l.sourceLineEnd,
                isSplit: false,
                splitIndex: 0,
                needsReEmbedding: true,
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
                contextualSummary: l.title,
                searchText: `${l.title}\n${l.rawMarkdown}`,
                createdAt: now,
                updatedAt: now,
            })),
        ];

        await db.delete(nodes).where(eq(nodes.bookId, newBookId));
        if (nodeRows.length > 0) {
            // Insert in chunks to respect param limits.
            const CHUNK = 25;
            for (let i = 0; i < nodeRows.length; i += CHUNK) {
                await db.insert(nodes).values(nodeRows.slice(i, i + CHUNK));
            }
        }
    }

    /** Replace the retrieval chunk for the whole unit. */
    async replaceChunk(newBookId: string, input: SaveInput, bookVersion: number): Promise<void> {
        const now = new Date();
        const { parsed, raw, countryId, gradeId, unitId, unitTitle, subjectSlug } = input;

        await db.delete(chunks).where(eq(chunks.bookId, newBookId));
        await db.insert(chunks).values({
            chunkId: uuid(),
            bookId: newBookId,
            version: bookVersion,
            text: unitTitle,
            fullText: raw,
            contextualSummary: unitTitle,
            embedding: null,
            embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            taskTypeUsed: "RETRIEVAL_DOCUMENT",
            countryId,
            gradeId,
            subjectId: subjectSlug,
            unitId,
            lessonId: parsed.lessons[0]?.id ?? unitId,
            sectionType: "explanation",
            pageNumber: null,
            sourceNodeId: unitId,
            keywords: parsed.lessons.flatMap((l) => l.keywords).slice(0, 30),
            tokenCount: Math.round(raw.length / 4),
            contentHash: await sha256Hex(raw),
            needsReEmbedding: true,
            searchText: `${unitTitle}\n${parsed.lessons.map((l) => l.title).join(" ")}`,
            createdAt: now,
        });
    }

    /** Build the upload result DTO. */
    buildResult(input: SaveInput, newBookId: string, bookVersion: number): CurriculumUploadResult {
        return {
            ok: true,
            fileName: input.fileName,
            bookId: newBookId,
            unitId: input.unitId,
            unitTitle: input.unitTitle,
            lessonsCount: input.parsed.lessons.length,
            version: bookVersion,
            warnings: input.warnings,
        };
    }
}

async function sha256Hex(s: string): Promise<string> {
    // Use the Web Crypto API (available in Node 18+ and Edge runtimes).
    const enc = new TextEncoder().encode(s);
    const buf = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}