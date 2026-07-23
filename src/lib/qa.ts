import { eq } from "drizzle-orm";
import { db } from "@/db";
import { referenceQuestions } from "@/db/schema";

/**
 * QA quality harness (Deliverable #8). 50 reference questions per book, each
 * with an expectedPath. The student-app query model (RETRIEVAL_QUERY) is used
 * to embed each question, then top-k chunks are ranked and hit-rate@5 / MRT
 * measured against expectedPath to verify structural accuracy.
 *
 * Reference questions are generated from the curriculum tree so they cover the
 * whole book. Stored in reference_questions for re-running after any upgrade.
 */

/** Generate ~50 reference questions from a node tree. */
export function generateReferenceQuestions(
  nodes: Array<{ id: string; title: string; type: string; path: string; content: string }>,
): Array<{ question: string; expectedPath: string }> {
  const out: Array<{ question: string; expectedPath: string }> = [];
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

export async function saveReferenceQuestions(
  bookId: string,
  questions: Array<{ question: string; expectedPath: string }>,
): Promise<number> {
  await db.delete(referenceQuestions).where(eq(referenceQuestions.bookId, bookId));
  const rows = questions.slice(0, 50).map((q, index) => ({
    bookId,
    index,
    question: q.question,
    expectedPath: q.expectedPath,
  }));
  if (rows.length) {
    // insert in chunks to respect param limits
    for (let i = 0; i < rows.length; i += 50) {
      await db.insert(referenceQuestions).values(rows.slice(i, i + 50));
    }
  }
  return rows.length;
}

export async function listReferenceQuestions(
  bookId: string,
): Promise<Array<{ index: number; question: string; expectedPath: string | null }>> {
  return db
    .select()
    .from(referenceQuestions)
    .where(eq(referenceQuestions.bookId, bookId))
    .orderBy(referenceQuestions.index)
    .then((rows) =>
      rows.map((r) => ({ index: r.index, question: r.question, expectedPath: r.expectedPath })),
    );
}

/** Cosine similarity between two L2-normalized vectors. */
export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}
