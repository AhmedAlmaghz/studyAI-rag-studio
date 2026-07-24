/**
 * Question Bank — Core types.
 *
 * Pure type definitions for the Question Bank feature. No runtime logic, no I/O.
 * These mirror the JSON shape documented in the QA reference conversation and
 * the relational tables in `@/shared/db/schema`.
 */

/** A single section (unit) inside a question bank JSON file. */
export interface QuestionBankSectionJson {
    id: string;
    title: string;
    order_index: number;
}

/** A single question inside a question bank JSON file. */
export interface QuestionBankQuestionJson {
    id: string;
    subject_id: string;
    section_id: string;
    question_text: string;
    options: string[];
    correct_option_index: number;
    explanation: string;
    difficulty: "EASY" | "MEDIUM" | "HARD";
    year?: number | null;
    term_name: string;
    is_ministerial: boolean;
    tags: string;
}

/** The full JSON structure of an imported question bank file. */
export interface QuestionBankJson {
    subject_id: string;
    subject_name: string;
    subject_code: string;
    sections: QuestionBankSectionJson[];
    questions: QuestionBankQuestionJson[];
}

/** Statistics returned after a successful import. */
export interface ImportStats {
    subjectId: string;
    sectionsCreated: number;
    sectionsUpdated: number;
    questionsCreated: number;
    questionsUpdated: number;
    totalQuestions: number;
    byDifficulty: Record<string, number>;
    byYear: Record<string, number>;
}

/** A single question DTO (read-side projection of a stored question row). */
export interface QuestionDTO {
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

/** A single section DTO (read-side projection of a stored section row). */
export interface QuestionBankSectionDTO {
    id: string;
    subjectId: string;
    title: string;
    orderIndex: number;
    questionsCount: number;
    createdAt: Date;
}

/** A single question-bank (subject) list item. */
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

/** Filters accepted by `IQuestionBankService.list()`. */
export interface QuestionBankFilters {
    /** When set, lists questions/sections for this subject; otherwise lists banks. */
    subjectId?: string;
    /** Maximum number of questions to return (default 500). */
    limit?: number;
}