import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { books, nodes, chunks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { parseCurriculumMarkdown, validateCurriculum } from "@/lib/curriculum";
import { uuid } from "@/lib/util";
import { EMBEDDING_SCHEMA_VERSION } from "@/config/embedding.config";

export const dynamic = "force-dynamic";

/**
 * POST /api/curriculum/upload
 *
 * Accepts a Markdown file containing a single UNIT (with YAML frontmatter
 * describing country/grade/book/unit). The unit is converted into:
 *   - 1 row in `books` (one book per unit; multiple units => multiple books)
 *   - N rows in `nodes` (one per lesson, with hierarchical path)
 *   - 1 row in `chunks` (the full unit text) for RAG retrieval
 *
 * The same exact shape described in the QA reference conversation.
 */
export async function POST(request: Request) {
    let fd: FormData;
    try {
        fd = await request.formData();
    } catch {
        return NextResponse.json(
            { ok: false, error: "صيغة الطلب غير صالحة (يتوقع FormData)" },
            { status: 400 },
        );
    }

    const file = fd.get("file");
    if (!file || typeof file !== "object" || !("text" in file)) {
        return NextResponse.json(
            { ok: false, error: "لم يتم إرفاق ملف Markdown للمنهج" },
            { status: 400 },
        );
    }
    const fileName = (file as File).name || "curriculum.md";
    if (!/\.(md|markdown|txt)$/i.test(fileName)) {
        return NextResponse.json(
            { ok: false, error: "نوع الملف غير مدعوم — يجب أن يكون .md أو .markdown" },
            { status: 400 },
        );
    }

    const raw = await (file as File).text();
    const parsed = parseCurriculumMarkdown(raw);
    const validation = validateCurriculum(parsed);
    if (!validation.ok) {
        return NextResponse.json(
            {
                ok: false,
                error: "الملف لا يطابق صيغة المنهج المعتمدة",
                validation,
            },
            { status: 400 },
        );
    }

    const fm = parsed.frontmatter;
    const countryId = String(fm.country_id ?? "ye");
    const gradeId = String(fm.grade_id ?? "g12_sc");
    const bookId = String(fm.book_id ?? "book_default");
    const unitId = String(fm.unit_id ?? "unit_default");
    const unitTitle = String(fm.unit_title ?? "وحدة بدون عنوان");
    const unitOrder = Number(fm.unit_order ?? 0);

    // Find an existing book matching (country, grade, subjectId, title) — each
    // distinct unit Markdown file is imported as its own book so the existing
    // /books/[id] review flow keeps working. We identify uniqueness by the
    // tuple (country, grade, subject, title) where subject is derived from the
    // frontmatter `book_id` slug and title is the unit title.
    const subjectSlug = String(fm.book_id ?? "default");
    const existingBook = (
        await db
            .select()
            .from(books)
            .where(
                and(
                    eq(books.countryId, countryId),
                    eq(books.gradeId, gradeId),
                    eq(books.subjectId, subjectSlug),
                    eq(books.title, unitTitle),
                ),
            )
            .limit(1)
    )[0];

    const targetBook = existingBook;
    const now = new Date();

    try {
        const newBookId = targetBook?.id ?? uuid();
        const bookVersion = (targetBook?.version ?? 0) + 1;

        if (!targetBook) {
            await db.insert(books).values({
                id: newBookId,
                countryId,
                gradeId,
                subjectId: subjectSlug,
                title: unitTitle,
                status: "draft",
                version: 1,
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
                errorSummary: null,
                reviewerId: null,
                stats: {
                    nodeCount: parsed.lessons.length,
                    chunkCount: 1,
                    avgChunkLength: Math.round(raw.length / Math.max(1, parsed.lessons.length)),
                    warningCount: validation.warnings.length,
                    embeddingTokens: 0,
                    embeddingVersion: EMBEDDING_SCHEMA_VERSION,
                },
                findings: validation.warnings.map((w) => ({ level: "warning", code: "FRONTMATTER", message: w })),
                rawSource: `<!-- ${fileName} -->\n${raw}`,
                createdAt: now,
                updatedAt: now,
            });
        } else {
            await db
                .update(books)
                .set({
                    status: "draft",
                    version: bookVersion,
                    updatedAt: now,
                    stats: {
                        ...(targetBook.stats as Record<string, number | string>),
                        nodeCount: parsed.lessons.length,
                        chunkCount: 1,
                        warningCount: validation.warnings.length,
                    },
                })
                .where(eq(books.id, targetBook.id));
        }

        // Insert nodes: one per lesson, plus one unit-level container node.
        const nodeRows = [
            {
                id: unitId,
                bookId: newBookId,
                version: bookVersion,
                type: "unit",
                title: unitTitle,
                content: parsed.lessons.map((l) => `# ${l.title}\n${l.rawMarkdown}`).join("\n\n"),
                rawBefore: raw,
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

        // Replace any prior nodes for this unit+version (idempotent re-import).
        await db.delete(nodes).where(eq(nodes.bookId, newBookId));
        if (nodeRows.length > 0) {
            // Insert in chunks to respect param limits.
            const CHUNK = 25;
            for (let i = 0; i < nodeRows.length; i += CHUNK) {
                await db.insert(nodes).values(nodeRows.slice(i, i + CHUNK));
            }
        }

        // One retrieval chunk for the whole unit (full text); the rest will be
        // generated by the embedding pipeline during Stage D.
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
            subjectId: String(fm.book_id ?? "default"),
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

        revalidatePath("/books");
        revalidatePath(`/books/${newBookId}`);
        revalidatePath("/curriculum");
        return NextResponse.json({
            ok: true,
            fileName,
            bookId: newBookId,
            unitId,
            unitTitle,
            lessonsCount: parsed.lessons.length,
            version: bookVersion,
            warnings: validation.warnings,
        });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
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
