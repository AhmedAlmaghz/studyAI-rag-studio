/**
 * Quality Assurance — Feature manifest.
 *
 * Owns the retrieval-quality harness (Deliverable #8): generates 50
 * reference questions from each book's content tree and measures
 * hit-rate@5 + MRR after re-embedding every question with
 * `RETRIEVAL_QUERY`.
 *
 * Depends on: ingestion (the node tree), search (the retrieval
 * infrastructure is shared with the student app).
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { QaService } from "./domain/qa.service";
import { QaRepository } from "./data/qa.repository";

export const qaManifest: FeatureManifest = {
    id: "qa",
    name: "ضمان الجودة (QA)",
    description:
        "مُقَيَّم جودة الاسترجاع: ٥٠ سؤالًا مرجعيًا لكل كتاب، يقيس hit-rate@5 و MRR بعد التضمين بنموذج الاستعلام.",
    defaultState: "enabled",
    routes: [],
    apiRoutes: ["/api/qa/[id]"],
    dependsOn: ["ingestion", "search"],
    register: (c) => {
        c.register(TOKENS.QaRepository, () => new QaRepository());
        c.register(TOKENS.IQaService, () => {
            const repo = new QaRepository();
            return new QaService(repo);
        });
    },
};
