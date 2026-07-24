import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { QuestionBankService } from "./domain/question-bank.service";
import { QuestionBankRepository } from "./data/question-bank.repository";

export const questionBankManifest: FeatureManifest = {
    id: "question-bank",
    name: "بنك الأسئلة",
    description: "استيراد وإدارة الأسئلة الوزارية",
    defaultState: "enabled",
    routes: ["/question-bank"],
    apiRoutes: ["/api/question-bank", "/api/question-bank/upload"],
    dependsOn: [],
    register: (c) => {
        c.register(TOKENS.IQuestionBankService, () => {
            const repo = new QuestionBankRepository();
            return new QuestionBankService(repo);
        });
    },
};