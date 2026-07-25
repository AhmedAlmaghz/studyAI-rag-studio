/**
 * QA — Domain service.
 *
 * Implements {@link IQaService} by orchestrating:
 *   1. Reference question generation from the content tree
 *   2. Persistence to the relational DB (`reference_questions`)
 *   3. Retrieval evaluation: embed each question with
 *      `RETRIEVAL_QUERY`, cosine-rank the active version's chunks,
 *      measure hit-rate@5 + MRR.
 */
import { embedQuery } from "@/shared/ai/ai";
import { getRepository } from "@/shared/storage";
import { getBookDetail } from "@/lib/service";
import type { IQaService } from "../core/qa.interface";
import type {
    ReferenceQuestion,
    QaRunResult,
    QaSampleEntry,
} from "../core/types";
import { QaRepository } from "../data/qa.repository";

/**
 * Cosine similarity between two L2-normalized vectors.
 *
 * Defined inline (rather than imported from `@/lib/qa`) so the
 * `features/qa` module is self-contained and avoids a circular
 * re-export with the legacy shim.
 */
export function cosine(a: number[], b: number[]): number {
    let dot = 0;
    for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
    return dot;
}

/** Generate ~50 reference questions from a node tree. */
export function generateReferenceQuestions(
    nodes: Array<{ id: string; title: string; type: string; path: string; content: string }>,
): ReferenceQuestion[] {
    const out: ReferenceQuestion[] = [];
    const templates: Record<string, (t: string) => string> = {
        definition: (t) => `ما المقصود بـ"${t}"؟`,
        example: (t) => `اذرب مثالاً على ${t}.`,
        exercise: (t) => `كيف أحل تمرين ${t}؟`,
        activity: (t) => `ما خطوات نشاط ${t}؟`,
        tip: (t) => `ما النصيحة المتعلقة بـ${t}؟`,
        lesson: (t) => `اشرح درس ${t}.`,
        section: (t) => `ماذا تعرف عن ${t}؟`,
        illustration: (t) => `كيف أُمثّل ${t} هندسيًا؟`,
    };
    for (const n of nodes) {
        const make = templates[n.type] ?? templates.section;
        // one templated question per node
        out.push({ question: make(n.title), expectedPath: n.path });
        // a second paraphrase for richer coverage on lesson/section nodes
        if (n.type === "lesson" || n.type === "section") {
            const first = n.content.split(/[.!؟\n]/)[0]?.trim().slice(0, 40);
            if (first) out.push({ question: `وضّح فكرة: ${first}…`, expectedPath: n.path });
        }
    }
    return out;
}

/**
 * Legacy-named alias preserved by the `@/lib/qa` shim so that any
 * caller still importing `saveReferenceQuestions` keeps working.
 * New code should call the {@link IQaService.saveQuestions} method.
 */
export async function saveReferenceQuestions(
    bookId: string,
    questions: ReferenceQuestion[],
): Promise<number> {
    return new QaRepository().saveQuestions(bookId, questions);
}

/**
 * Legacy-named alias preserved by the `@/lib/qa` shim so that any
 * caller still importing `listReferenceQuestions` keeps working.
 * New code should call the {@link IQaService.listQuestions} method.
 */
export async function listReferenceQuestions(bookId: string) {
    return new QaRepository().listQuestions(bookId);
}

export class QaService implements IQaService {
    constructor(private readonly repo: QaRepository = new QaRepository()) { }

    generate(
        nodes: Array<{ id: string; title: string; type: string; path: string; content: string }>,
    ): ReferenceQuestion[] {
        return generateReferenceQuestions(nodes);
    }

    async saveQuestions(bookId: string, questions: ReferenceQuestion[]): Promise<number> {
        return this.repo.saveQuestions(bookId, questions);
    }

    async listQuestions(bookId: string) {
        return this.repo.listQuestions(bookId);
    }

    async runEvaluation(bookId: string): Promise<QaRunResult> {
        try {
            const questions = await this.repo.listQuestions(bookId);
            if (!questions.length) {
                return {
                    ok: false,
                    evaluated: 0,
                    hitRateAt5: 0,
                    mrr: 0,
                    embeddingTask: "RETRIEVAL_QUERY",
                    sample: [],
                    error: "لا توجد أسئلة مرجعية — ولّدها أولًا",
                };
            }
            const repo = getRepository();
            void repo; // touch the repo to ensure it is initialized
            const scored = await this.repo.loadActiveVersionChunks(bookId);

            // Map chunk source node -> its canonical path for evaluation.
            const nodePath = new Map<string, string>();
            const detail = await getBookDetail(bookId);
            for (const n of detail.nodes) nodePath.set(n.id, n.path);

            // ====== DIAGNOSTIC LOGGING START ======
            const chunksWithEmbedding = scored.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
            const chunksWithoutEmbedding = scored.length - chunksWithEmbedding.length;
            const orphanChunks = scored.filter((c) => !nodePath.has(c.sourceNodeId));
            const uniqueExpectedPaths = [...new Set(questions.map((q) => q.expectedPath).filter(Boolean))];
            const uniqueChunkPaths = [...new Set(scored.map((c) => nodePath.get(c.sourceNodeId)).filter(Boolean))];

            console.log("[QA-DIAG] === Evaluation Diagnostics ===");
            console.log(`[QA-DIAG] Book: ${bookId}`);
            console.log(`[QA-DIAG] Reference questions: ${questions.length}`);
            console.log(`[QA-DIAG] Active version chunks (total): ${scored.length}`);
            console.log(`[QA-DIAG] Chunks WITH embedding: ${chunksWithEmbedding.length}`);
            console.log(`[QA-DIAG] Chunks WITHOUT embedding: ${chunksWithoutEmbedding}`);
            console.log(`[QA-DIAG] Detail nodes (for path lookup): ${detail.nodes.length}`);
            console.log(`[QA-DIAG] Orphan chunks (sourceNodeId not in nodes): ${orphanChunks.length}`);
            if (orphanChunks.length > 0) {
                console.log(`[QA-DIAG] Orphan sample (first 3):`, orphanChunks.slice(0, 3).map((c) => ({
                    chunkId: c.chunkId,
                    sourceNodeId: c.sourceNodeId,
                    resolvedPath: nodePath.get(c.sourceNodeId) ?? "(empty)",
                })));
            }
            console.log(`[QA-DIAG] Unique expectedPaths in questions (${uniqueExpectedPaths.length}):`, uniqueExpectedPaths.slice(0, 5));
            console.log(`[QA-DIAG] Unique chunk paths in DB (${uniqueChunkPaths.length}):`, uniqueChunkPaths.slice(0, 5));
            // Detect path overlap
            const overlap = uniqueExpectedPaths.filter((p) => uniqueChunkPaths.some((cp) => cp && p && cp.startsWith(p)));
            console.log(`[QA-DIAG] Expected paths that match some chunk path (startsWith): ${overlap.length}/${uniqueExpectedPaths.length}`);
            if (overlap.length === 0 && uniqueExpectedPaths.length > 0 && uniqueChunkPaths.length > 0) {
                console.log(`[QA-DIAG] ⚠️ NO PATH OVERLAP DETECTED. Sample expectedPath: "${uniqueExpectedPaths[0]}"`);
                console.log(`[QA-DIAG] ⚠️ Sample chunkPath: "${uniqueChunkPaths[0]}"`);
            }
            // ====== DIAGNOSTIC LOGGING END ======

            let hits = 0;
            let mrrSum = 0;
            let evaluated = 0;
            const sample: QaSampleEntry[] = [];
            let firstSampleLogged = false;

            for (const q of questions.slice(0, 50)) {
                const qvec = await embedQuery(q.question);
                const ranked = scored
                    .map((c) => ({ c, s: cosine(qvec, c.embedding), path: nodePath.get(c.sourceNodeId) ?? "" }))
                    .sort((a, b) => b.s - a.s)
                    .slice(0, 5);
                const topPath = ranked[0]?.path ?? null;
                const topScore = ranked[0]?.s ?? null;
                const hit = !!q.expectedPath && ranked.some((r) => r.path.startsWith(q.expectedPath!));
                if (hit) hits++;
                const rank = ranked.findIndex((r) => q.expectedPath && r.path.startsWith(q.expectedPath!));
                if (rank >= 0) mrrSum += 1 / (rank + 1);
                evaluated++;
                if (sample.length < 8) sample.push({ q: q.question, expected: q.expectedPath, top: topPath, hit });

                // Log first question in full detail
                if (!firstSampleLogged) {
                    firstSampleLogged = true;
                    console.log(`[QA-DIAG] === First Question Detail ===`);
                    console.log(`[QA-DIAG] Q: "${q.question}"`);
                    console.log(`[QA-DIAG] Expected path: "${q.expectedPath}"`);
                    console.log(`[QA-DIAG] Top 5 ranked:`, ranked.map((r, i) => ({
                        rank: i,
                        score: r.s.toFixed(4),
                        path: r.path || "(empty)",
                        hit_match: r.path.startsWith(q.expectedPath ?? ""),
                    })));
                    console.log(`[QA-DIAG] Result: hit=${hit}, topPath="${topPath}", topScore=${topScore?.toFixed(4)}`);
                }
            }

            console.log(`[QA-DIAG] === Final Results ===`);
            console.log(`[QA-DIAG] Evaluated: ${evaluated}, Hits: ${hits}, MRR sum: ${mrrSum.toFixed(3)}`);
            console.log(`[QA-DIAG] Hit-Rate@5: ${evaluated ? (hits / evaluated).toFixed(3) : 0}, MRR: ${evaluated ? (mrrSum / evaluated).toFixed(3) : 0}`);

            return {
                ok: true,
                evaluated,
                hitRateAt5: evaluated ? +(hits / evaluated).toFixed(3) : 0,
                mrr: evaluated ? +(mrrSum / evaluated).toFixed(3) : 0,
                embeddingTask: "RETRIEVAL_QUERY",
                sample,
            };
        } catch (e) {
            console.error(`[QA-DIAG] ❌ Evaluation failed:`, e);
            return {
                ok: false,
                evaluated: 0,
                hitRateAt5: 0,
                mrr: 0,
                embeddingTask: "RETRIEVAL_QUERY",
                sample: [],
                error: e instanceof Error ? e.message : String(e),
            };
        }
    }

    async regenerate(bookId: string): Promise<{ ok: boolean; generated: number; error?: string }> {
        try {
            const detail = await getBookDetail(bookId);
            if (!detail.book) {
                return { ok: false, generated: 0, error: "الكتاب غير موجود" };
            }
            const questions = generateReferenceQuestions(
                detail.nodes.map((n) => ({
                    id: n.id,
                    title: n.title,
                    type: n.type,
                    path: n.path,
                    content: n.content,
                })),
            );
            const saved = await this.repo.saveQuestions(bookId, questions);
            return { ok: true, generated: saved };
        } catch (e) {
            return { ok: false, generated: 0, error: e instanceof Error ? e.message : String(e) };
        }
    }
}
