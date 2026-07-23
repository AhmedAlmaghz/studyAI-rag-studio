import { NextResponse } from "next/server";
import { getBookDetail } from "@/lib/service";
import { generateReferenceQuestions, saveReferenceQuestions, listReferenceQuestions, cosine } from "@/lib/qa";
import { embedQuery } from "@/lib/ai";
import type { RetrievalChunk } from "@/lib/schemas";
import { getRepository } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * QA harness (Deliverable #8). Two modes:
 *  POST /api/qa/{bookId}            -> generate + save 50 reference questions
 *  GET  /api/qa/{bookId}?run=true   -> embed each question (RETRIEVAL_QUERY) and
 *     measure hit-rate@5 against expectedPath using stored chunk vectors.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const detail = await getBookDetail(id);
    if (!detail.book) return NextResponse.json({ ok: false, error: "الكتاب غير موجود" }, { status: 404 });

    const questions = generateReferenceQuestions(
      detail.nodes.map((n) => ({ id: n.id, title: n.title, type: n.type, path: n.path, content: n.content })),
    );
    const saved = await saveReferenceQuestions(id, questions);
    return NextResponse.json({ ok: true, generated: saved });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const questions = await listReferenceQuestions(id);
    if (!questions.length) {
      return NextResponse.json({ ok: false, error: "لا توجد أسئلة مرجعية — ولّدها أولًا" }, { status: 404 });
    }
    const repo = getRepository();
    await repo.listChunks(id);
  // Need full embeddings for scoring; fetch from the postgres repo directly.
  const { db } = await import("@/db");
  const { chunks: chunksTable } = await import("@/db/schema");
  const { eq, and, sql } = await import("drizzle-orm");
  // Score only the LATEST/active version's chunks (old versions are retained).
  const maxRow = await db
    .select({ v: sql<number>`max(${chunksTable.version})` })
    .from(chunksTable)
    .where(eq(chunksTable.bookId, id));
  const activeVersion = (maxRow[0]?.v as number | undefined) ?? undefined;
  const rows = await db
    .select()
    .from(chunksTable)
    .where(
      activeVersion != null
        ? and(eq(chunksTable.bookId, id), eq(chunksTable.version, activeVersion))
        : eq(chunksTable.bookId, id),
    );
  const scored: RetrievalChunk[] = rows
    .filter((r) => r.embedding && r.embedding.length === 1536)
    .map((r) => ({ ...(r as unknown as RetrievalChunk), embedding: r.embedding as number[] }));

  // Map chunk source node -> its canonical path for evaluation.
  const nodePath = new Map<string, string>();
  const detail = await getBookDetail(id);
  for (const n of detail.nodes) nodePath.set(n.id, n.path);

  let hits = 0;
  let mrrSum = 0;
  let evaluated = 0;
  const sample: Array<{ q: string; expected: string | null; top: string | null; hit: boolean }> = [];

  for (const q of questions.slice(0, 50)) {
    const qvec = await embedQuery(q.question);
    const ranked = scored
      .map((c) => ({ c, s: cosine(qvec, c.embedding), path: nodePath.get(c.sourceNodeId) ?? "" }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 5);
    const topPath = ranked[0]?.path ?? null;
    const hit = !!q.expectedPath && ranked.some((r) => r.path.startsWith(q.expectedPath!));
    if (hit) hits++;
    const rank = ranked.findIndex((r) => q.expectedPath && r.path.startsWith(q.expectedPath!));
    if (rank >= 0) mrrSum += 1 / (rank + 1);
    evaluated++;
    if (sample.length < 8) sample.push({ q: q.question, expected: q.expectedPath, top: topPath, hit });
  }

    return NextResponse.json({
      ok: true,
      evaluated,
      hitRateAt5: evaluated ? +(hits / evaluated).toFixed(3) : 0,
      mrr: evaluated ? +(mrrSum / evaluated).toFixed(3) : 0,
      embeddingTask: "RETRIEVAL_QUERY",
      sample,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
