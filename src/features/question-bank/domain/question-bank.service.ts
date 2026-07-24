/**
 * Question Bank — Domain layer.
 *
 * Business logic for importing ministerial question JSON files, validating
 * them with Zod, and reading/deleting question banks. The service delegates
 * all persistence to `QuestionBankRepository` and all catalog validation to
 * the shared domain enums (`@/shared/util/domain`).
 *
 * Migrated from `src/lib/question-bank.ts`.
 */
import { z } from "zod";
import { db } from "@/shared/db";
import { SUBJECTS, GRADES, COUNTRIES } from "@/shared/util/domain";
import type { IQuestionBankService } from "../core/question-bank.interface";
import type {
    QuestionBankJson,
    QuestionDTO,
    ImportStats,
    QuestionBankFilters,
    QuestionBankListItem,
    QuestionBankSectionDTO,
} from "../core/types";
import { QuestionBankRepository } from "../data/question-bank.repository";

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

/* ------------------------- Public service API ------------------------- */

export class QuestionBankService implements IQuestionBankService {
    constructor(private readonly repo: QuestionBankRepository = new QuestionBankRepository()) { }

    /** Parse a JSON string and validate the structure. Throws on invalid input. */
    parseJson(jsonString: string): QuestionBankJson {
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
            const first = parsed.error.issues[0];
            const path = (first?.path ?? []).join(".");
            throw new Error(`بنية الملف غير صحيحة — ${path}: ${first?.message ?? "حقل غير صالح"}`);
        }
        // Cross-check: correct_option_index must be within options range.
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
     * Bulk upsert a parsed question bank into the relational DB. Validates the
     * referenced subject/grade/country against the canonical catalogs before
     * any DB write so partial corruption cannot leak into the live dataset.
     * The three writes (subject, sections, questions) run in a single
     * transaction so the dataset is always internally consistent.
     */
    async importJson(
        json: unknown,
        meta: { countryId?: string; gradeId?: string } = {},
    ): Promise<ImportStats> {
        const data = QuestionBankJsonSchema.parse(json);
        const countryId = meta.countryId ?? "ye";
        const gradeId = meta.gradeId ?? "g12_sc";

        if (!SUBJECTS.some((s) => s.id === data.subject_id)) {
            throw new Error("Subject not found: " + data.subject_id);
        }
        if (!GRADES.some((g) => g.id === gradeId)) {
            throw new Error("Grade not found: " + gradeId);
        }
        if (!COUNTRIES.some((c) => c.id === countryId)) {
            throw new Error("Country not found: " + countryId);
        }

        // Cross-check correct_option_index again (defensive — parseJson may be bypassed).
        for (const q of data.questions) {
            if (q.correct_option_index >= q.options.length) {
                throw new Error(
                    `السؤال "${q.id}": correct_option_index خارج نطاق الخيارات المتاحة (${q.options.length} خيار)`,
                );
            }
        }

        return db.transaction(async (tx) => {
            await this.repo.upsertSubject(data, countryId, gradeId, tx);
            const sections = await this.repo.replaceSections(data, tx);
            const questions = await this.repo.upsertQuestions(data, tx);
            const stats = this.repo.computeStats(data);

            return {
                subjectId: data.subject_id,
                sectionsCreated: sections.created,
                sectionsUpdated: sections.updated,
                questionsCreated: questions.created,
                questionsUpdated: questions.updated,
                totalQuestions: data.questions.length,
                byDifficulty: stats.byDifficulty,
                byYear: stats.byYear,
            };
        });
    }

    /** List questions for a subject (when `filters.subjectId` is set). */
    async list(filters?: QuestionBankFilters): Promise<QuestionDTO[]> {
        if (filters?.subjectId) {
            return this.repo.listQuestions(filters.subjectId, filters.limit ?? 500);
        }
        return [];
    }

    /** List all question banks (subjects) with counters. */
    async listBanks(): Promise<QuestionBankListItem[]> {
        return this.repo.listBanks();
    }

    /** List sections for a subject. */
    async listSections(subjectId: string): Promise<QuestionBankSectionDTO[]> {
        return this.repo.listSections(subjectId);
    }

    /** Delete an entire question bank (subject + sections + questions). */
    async deleteSubject(subjectId: string): Promise<void> {
        await this.repo.deleteSubject(subjectId);
    }
}