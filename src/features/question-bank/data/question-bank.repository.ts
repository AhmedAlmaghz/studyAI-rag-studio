/**
 * Question Bank — Data layer.
 *
 * Encapsulates every Drizzle operation against the `question_bank_*` tables.
 * The service layer depends on this repository and never touches the DB
 * directly, keeping the persistence concern isolated and swappable.
 *
 * Every mutating method accepts an optional transaction client (`tx`). When
 * omitted, the global `db` is used. This lets the service wrap the whole
 * import in a single atomic transaction while keeping the repository testable
 * in isolation.
 */
import { eq, sql } from "drizzle-orm";
import { db } from "@/shared/db";
import {
    questionBankSubjects,
    questionBankSections,
    questionBankQuestions,
} from "@/shared/db/schema";
import type {
    QuestionBankJson,
    ImportStats,
    QuestionDTO,
    QuestionBankSectionDTO,
    QuestionBankListItem,
} from "../core/types";

/**
 * The repository methods are shared by the root client and a transaction.
 * Drizzle exposes different concrete generic types for each dialect, so the
 * small structural surface used here is intentionally represented as `any`.
 */
type DbClient = any;

export class QuestionBankRepository {
    /** Upsert the subject row and return whether it pre-existed. */
    async upsertSubject(
        data: QuestionBankJson,
        countryId: string,
        gradeId: string,
        tx: DbClient = db,
    ): Promise<{ existed: boolean }> {
        const existing = (
            await tx
                .select()
                .from(questionBankSubjects)
                .where(eq(questionBankSubjects.id, data.subject_id))
                .limit(1)
        )[0];

        if (existing) {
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
            return { existed: true };
        }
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
        return { existed: false };
    }

    /** Replace all sections for a subject to mirror the JSON exactly. */
    async replaceSections(
        data: QuestionBankJson,
        tx: DbClient = db,
    ): Promise<{ created: number; updated: number }> {
        const existingSections = await tx
            .select({ id: questionBankSections.id })
            .from(questionBankSections)
            .where(eq(questionBankSections.subjectId, data.subject_id));

        const existingIds = new Set(existingSections.map((s: { id: string }) => s.id));
        const updated = data.sections.filter((s) => existingIds.has(s.id)).length;
        const created = data.sections.length - updated;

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
        return { created, updated };
    }

    /** Bulk upsert questions for a subject; returns created/updated counts. */
    async upsertQuestions(
        data: QuestionBankJson,
        tx: DbClient = db,
    ): Promise<{ created: number; updated: number }> {
        if (data.questions.length === 0) return { created: 0, updated: 0 };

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

        const existingIds = new Set(
            (
                await tx
                    .select({ id: questionBankQuestions.id })
                    .from(questionBankQuestions)
                    .where(eq(questionBankQuestions.subjectId, data.subject_id))
            ).map((r: { id: string }) => r.id),
        );
        const created = values.filter((v) => !existingIds.has(v.id)).length;
        const updated = values.length - created;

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

        return { created, updated };
    }

    /** List all question banks (subjects) with section counters. */
    async listBanks(): Promise<QuestionBankListItem[]> {
        const rows = await db.select().from(questionBankSubjects);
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

    /** List questions for a subject (capped). */
    async listQuestions(subjectId: string, limit = 500): Promise<QuestionDTO[]> {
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

    /** List sections for a subject. */
    async listSections(subjectId: string): Promise<QuestionBankSectionDTO[]> {
        const rows = await db
            .select()
            .from(questionBankSections)
            .where(eq(questionBankSections.subjectId, subjectId));
        return rows.map((r) => ({
            id: r.id,
            subjectId: r.subjectId,
            title: r.title,
            orderIndex: r.orderIndex,
            questionsCount: r.questionsCount,
            createdAt: r.createdAt,
        }));
    }

    /** Delete an entire question bank (subject + sections + questions). */
    async deleteSubject(subjectId: string): Promise<void> {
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

    /** Compute import stats (byDifficulty / byYear) from the parsed payload. */
    computeStats(data: QuestionBankJson): Pick<ImportStats, "byDifficulty" | "byYear"> {
        const byDifficulty: Record<string, number> = { EASY: 0, MEDIUM: 0, HARD: 0 };
        const byYear: Record<string, number> = {};
        for (const q of data.questions) {
            byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] ?? 0) + 1;
            const yKey = String(q.year ?? "غير محدد");
            byYear[yKey] = (byYear[yKey] ?? 0) + 1;
        }
        return { byDifficulty, byYear };
    }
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