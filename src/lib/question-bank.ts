/**
 * Question Bank service (Phase 9).
 *
 * Mirror of the Kotlin `importQuestionsFromJson` in the QA reference conversation:
 * - Parses the documented JSON shape (subject + sections + questions)
 * - Performs bulk insert/upsert into the relational DB (PG or SQLite)
 * - Returns the resulting statistics for the UI
 *
 * Zod validates the file BEFORE any DB write so partial corruption cannot leak
 * into the live dataset.
 */
import { z } from "zod";
import { db } from "@/db";
import { questionBankSubjects, questionBankSections, questionBankQuestions } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { SUBJECTS, GRADES, COUNTRIES } from "@/lib/domain";

/* ----------------------------- Zod schemas ----------------------------- */

export const QuestionJsonSchema = z.object({
    id: z.string().trim().min(1),
    subject_id: z.string().trim().min(1),
    section_id: z.string().trim().min(1),
    question_text: z.string().trim().min(1, "نص السؤال مطلوب"),
    options: z.array(z.string()).min(2, "يحتاج السؤال إلى خيارين على الأقل").max(10),
    correct_option_index: z.number().int().nonnegative(),
    explanation: z.string().default(""),
    difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
    year: z.number().int().nullable().optional(),
    term_name: z.string().default(""),
    is_ministerial: z.boolean().default(true),
    tags: z.string().default(""),
});

export const SectionJsonSchema = z.object({
    id: z.string().trim().min(1),
    title: z.string().trim().min(1),
    order_index: z.number().int().nonnegative().default(0),
});

export const QuestionBankJsonSchema = z.object({
    subject_id: z.string().trim().min(1),
    subject_name: z.string().trim().min(1),
    subject_code: z.string().trim().min(1),
    sections: z.array(SectionJsonSchema).default([]),
    questions: z.array(QuestionJsonSchema).min(1, "لا توجد أسئلة في الملف"),
});

export type QuestionBankJson = z.infer<typeof QuestionBankJsonSchema>;

/* ----------------------- Import result / summary ----------------------- */

export interface QuestionBankImportResult {
    subjectId: string;
    sectionsCreated: number;
    sectionsUpdated: number;
    questionsCreated: number;
    questionsUpdated: number;
    totalQuestions: number;
    byDifficulty: Record<string, number>;
    byYear: Record<string, number>;
}

/* ------------------------- Public service API ------------------------- */

/**
 * Parse the JSON string and validate the structure. Throws on invalid input.
 */
export function parseQuestionBankJson(jsonString: string): QuestionBankJson {
    let raw: unknown;
    try {
        raw = JSON.parse(jsonString);
    } catch (e) {
        throw new Error(
            `الملف ليس JSON صالحاً: ${e instanceof Error ? e.message : String(e)}`,
        );
    }
    const parsed = QuestionBankJsonSchema.safeParse(raw);
    if (!parsed.success) {
        // zod's typed error exposes issues via `issues` (also exposed through `errors`
        // on ZodError, but the public typed surface is `issues`).
        const first = parsed.error.issues[0];
        const path = (first?.path ?? []).join(".");
        throw new Error(`بنية الملف غير صحيحة — ${path}: ${first?.message ?? "حقل غير صالح"}`);
    }
    // Cross-check: correct_option_index must be within options range
    for (const q of parsed.data.questions) {
        if (q.correct_option_index >= q.options.length) {
            throw new Error(
                `السؤال "${q.id}": correct_option_index خارج نطاق الخيارات المتاحة (${q.options.length} خيار)`,
            );
        }
    }
    return parsed.data;
}

/**
 * Bulk upsert a parsed question bank into the relational DB. Wraps the three
 * inserts (subject, sections, questions) in a single transaction so the
 * dataset is always internally consistent.
 */
export async function importQuestionBank(
    data: QuestionBankJson,
    meta: { countryId?: string; gradeId?: string } = {},
): Promise<QuestionBankImportResult> {
    const countryId = meta.countryId ?? "ye";
    const gradeId = meta.gradeId ?? "g12_sc";

    // Foreign-key validation: verify the referenced subject, grade, and country
    // exist in the canonical catalogs (domain.ts) before any DB write. This
    // prevents orphaned question banks pointing at non-existent catalog rows.
    // The catalogs are static CatalogItem[] arrays (no separate DB tables), so
    // we validate against the in-memory source of truth which is shared by both
    // the SQLite and PostgreSQL backends.
    if (!SUBJECTS.some((s) => s.id === data.subject_id)) {
        throw new Error("Subject not found: " + data.subject_id);
    }
    if (!GRADES.some((g) => g.id === gradeId)) {
        throw new Error("Grade not found: " + gradeId);
    }
    if (!COUNTRIES.some((c) => c.id === countryId)) {
        throw new Error("Country not found: " + countryId);
    }

    return db.transaction(async (tx) => {
        /* ----- subject (upsert) ----- */
        const existingSubjectRows = await tx
            .select()
            .from(questionBankSubjects)
            .where(eq(questionBankSubjects.id, data.subject_id))
            .limit(1);
        const existingSubject = existingSubjectRows[0];

        if (existingSubject) {
            await tx
                .update(questionBankSubjects)
                .set({
                    name: data.subject_name,
                    code: data.subject_code,
                    countryId,
                    gradeId,
                    totalQuestionsCount: data.questions.length,
                    updatedAt: new Date(),
                })
                .where(eq(questionBankSubjects.id, data.subject_id));
        } else {
            await tx.insert(questionBankSubjects).values({
                id: data.subject_id,
                name: data.subject_name,
                code: data.subject_code,
                countryId,
                gradeId,
                totalQuestionsCount: data.questions.length,
                createdAt: new Date(),
                updatedAt: new Date(),
            });
        }

        /* ----- sections (delete + re-insert to mirror the JSON exactly) ----- */
        const existingSections = await tx
            .select({ id: questionBankSections.id })
            .from(questionBankSections)
            .where(eq(questionBankSections.subjectId, data.subject_id));

        // Track how many sections already existed before the re-insert so the
        // result can report "updated" vs "created" accurately. A section counts
        // as updated when its id was already present in the prior dataset.
        const existingSectionIds = new Set(existingSections.map((s) => s.id));
        const sectionsUpdated = data.sections.filter((s) => existingSectionIds.has(s.id)).length;
        const sectionsCreated = data.sections.length - sectionsUpdated;

        if (existingSections.length > 0) {
            await tx
                .delete(questionBankSections)
                .where(eq(questionBankSections.subjectId, data.subject_id));
        }
        if (data.sections.length > 0) {
            await tx.insert(questionBankSections).values(
                data.sections.map((s) => ({
                    id: s.id,
                    subjectId: data.subject_id,
                    title: s.title,
                    orderIndex: s.order_index,
                    questionsCount: data.questions.filter((q) => q.section_id === s.id).length,
                    createdAt: new Date(),
                })),
            );
        }

        /* ----- questions (upsert) ----- */
        let questionsCreated = 0;
        let questionsUpdated = 0;

        // Use a single bulk INSERT ... ON CONFLICT in PG / INSERT OR REPLACE in SQLite
        // to keep the operation atomic and fast even for 10,000+ rows.
        if (data.questions.length > 0) {
            // `optionsJson` is declared as a typed `string[]` in the schema, so we
            // pass the array directly. Drizzle's pg driver serializes it to JSON
            // automatically when writing into a `jsonb` column.
            const values = data.questions.map((q) => ({
                id: q.id,
                subjectId: q.subject_id,
                sectionId: q.section_id,
                questionText: q.question_text,
                optionsJson: q.options,
                correctOptionIndex: q.correct_option_index,
                explanation: q.explanation,
                difficulty: q.difficulty,
                year: q.year ?? null,
                termName: q.term_name,
                isMinisterial: q.is_ministerial,
                tags: q.tags,
                createdAt: new Date(),
            }));

            // Determine which are new vs existing in a single query, so the UI can
            // show "X new, Y updated" without a second round-trip.
            const existingIds = new Set(
                (
                    await tx
                        .select({ id: questionBankQuestions.id })
                        .from(questionBankQuestions)
                        .where(eq(questionBankQuestions.subjectId, data.subject_id))
                ).map((r) => r.id),
            );
            questionsCreated = values.filter((v) => !existingIds.has(v.id)).length;
            questionsUpdated = values.length - questionsCreated;

            // PG: ON CONFLICT DO UPDATE; SQLite: ON CONFLICT DO UPDATE (also supported in modern libsql).
            await tx
                .insert(questionBankQuestions)
                .values(values)
                .onConflictDoUpdate({
                    target: questionBankQuestions.id,
                    set: {
                        subjectId: sql`excluded.subject_id`,
                        sectionId: sql`excluded.section_id`,
                        questionText: sql`excluded.question_text`,
                        optionsJson: sql`excluded.options_json`,
                        correctOptionIndex: sql`excluded.correct_option_index`,
                        explanation: sql`excluded.explanation`,
                        difficulty: sql`excluded.difficulty`,
                        year: sql`excluded.year`,
                        termName: sql`excluded.term_name`,
                        isMinisterial: sql`excluded.is_ministerial`,
                        tags: sql`excluded.tags`,
                    },
                });
        }

        /* ----- stats ----- */
        const byDifficulty: Record<string, number> = { EASY: 0, MEDIUM: 0, HARD: 0 };
        const byYear: Record<string, number> = {};
        for (const q of data.questions) {
            byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] ?? 0) + 1;
            const yKey = String(q.year ?? "غير محدد");
            byYear[yKey] = (byYear[yKey] ?? 0) + 1;
        }

        return {
            subjectId: data.subject_id,
            sectionsCreated,
            sectionsUpdated,
            questionsCreated,
            questionsUpdated,
            totalQuestions: data.questions.length,
            byDifficulty,
            byYear,
        };
    });
}

/* ------------------------- Read-side helpers ------------------------- */

export interface QuestionBankListItem {
    id: string;
    name: string;
    code: string;
    countryId: string;
    gradeId: string;
    totalQuestionsCount: number;
    sectionsCount: number;
    updatedAt: string;
}

export async function listQuestionBanks(): Promise<QuestionBankListItem[]> {
    const rows = await db.select().from(questionBankSubjects);
    // For each subject, count sections in one bulk query to avoid N+1.
    const allSections = await db.select().from(questionBankSections);
    const sectionsBySubject = new Map<string, number>();
    for (const s of allSections) {
        sectionsBySubject.set(s.subjectId, (sectionsBySubject.get(s.subjectId) ?? 0) + 1);
    }
    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        countryId: r.countryId,
        gradeId: r.gradeId,
        totalQuestionsCount: r.totalQuestionsCount,
        sectionsCount: sectionsBySubject.get(r.id) ?? 0,
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
    }));
}

export interface QuestionRow {
    id: string;
    subjectId: string;
    sectionId: string;
    questionText: string;
    options: string[];
    correctOptionIndex: number;
    explanation: string;
    difficulty: string;
    year: number | null;
    termName: string;
    isMinisterial: boolean;
    tags: string;
}

export async function listQuestionsBySubject(
    subjectId: string,
    limit = 500,
): Promise<QuestionRow[]> {
    const rows = await db
        .select()
        .from(questionBankQuestions)
        .where(eq(questionBankQuestions.subjectId, subjectId))
        .limit(limit);
    return rows.map((r) => ({
        id: r.id,
        subjectId: r.subjectId,
        sectionId: r.sectionId,
        questionText: r.questionText,
        options: parseOptions(r.optionsJson),
        correctOptionIndex: r.correctOptionIndex,
        explanation: r.explanation,
        difficulty: r.difficulty,
        year: r.year,
        termName: r.termName,
        isMinisterial: r.isMinisterial,
        tags: r.tags,
    }));
}

export async function listSectionsBySubject(subjectId: string) {
    return db
        .select()
        .from(questionBankSections)
        .where(eq(questionBankSections.subjectId, subjectId));
}

export async function deleteQuestionBank(subjectId: string): Promise<void> {
    await db.transaction(async (tx) => {
        await tx
            .delete(questionBankQuestions)
            .where(eq(questionBankQuestions.subjectId, subjectId));
        await tx
            .delete(questionBankSections)
            .where(eq(questionBankSections.subjectId, subjectId));
        await tx.delete(questionBankSubjects).where(eq(questionBankSubjects.id, subjectId));
    });
}

function parseOptions(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw as string[];
    if (typeof raw === "string") {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
}
