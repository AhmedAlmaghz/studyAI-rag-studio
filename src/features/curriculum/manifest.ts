import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { CurriculumService } from "./domain/curriculum.service";
import { CurriculumRepository } from "./data/curriculum.repository";

export const curriculumManifest: FeatureManifest = {
    id: "curriculum",
    name: "استيراد المناهج",
    description: "رفع ملفات المناهج المبسطة بـ YAML frontmatter",
    defaultState: "enabled",
    routes: ["/curriculum"],
    apiRoutes: ["/api/curriculum/upload"],
    dependsOn: [],
    register: (c) => {
        c.register(TOKENS.ICurriculumService, () => {
            const repo = new CurriculumRepository();
            return new CurriculumService(repo);
        });
    },
};