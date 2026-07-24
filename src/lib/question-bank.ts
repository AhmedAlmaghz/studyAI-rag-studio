// This file is a re-export shim. The actual implementation has been migrated to
// src/features/question-bank/. Import from the feature module directly in new code.
export * from "@/features/question-bank/domain/question-bank.service";
export type {
    QuestionBankJson,
    QuestionDTO,
    ImportStats,
    QuestionBankFilters,
    QuestionBankListItem,
    QuestionBankSectionDTO,
} from "@/features/question-bank/core/types";
export type { IQuestionBankService } from "@/features/question-bank/core/question-bank.interface";
