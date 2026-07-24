import type {
    QuestionBankJson,
    QuestionDTO,
    ImportStats,
    QuestionBankFilters,
} from "./types";

/**
 * Public contract of the Question Bank feature.
 *
 * Other features may depend **only** on this interface, never on the concrete
 * `QuestionBankService` implementation.
 */
export interface IQuestionBankService {
    /** Parse, validate (Zod), and bulk-upsert a question-bank JSON payload. */
    importJson(json: unknown, meta?: { countryId?: string; gradeId?: string }): Promise<ImportStats>;

    /** Parse a JSON string into a validated `QuestionBankJson` (no DB write). */
    parseJson(jsonString: string): QuestionBankJson;

    /** List questions for a subject (when `filters.subjectId` is set) or all banks. */
    list(filters?: QuestionBankFilters): Promise<QuestionDTO[]>;

    /** List all question banks (subjects) with counters. */
    listBanks(): Promise<import("./types").QuestionBankListItem[]>;

    /** List sections for a subject. */
    listSections(subjectId: string): Promise<import("./types").QuestionBankSectionDTO[]>;

    /** Delete an entire question bank (subject + sections + questions). */
    deleteSubject(subjectId: string): Promise<void>;
}