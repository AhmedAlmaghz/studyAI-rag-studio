/**
 * Ingestion — Feature manifest.
 *
 * The ingestion feature owns:
 *   - The 5-stage pipeline (parse → enrich → build → embed → validate)
 *   - The upload + atomic-save orchestration
 *   - The "bump vs incremental" mode chooser
 *
 * Dependencies: storage (for `getRepository`), ai (for `createAiClient`),
 * shared/util (uuid, nowIso, config). It does NOT depend on the curriculum
 * or question-bank features: those each call into ingestion in turn.
 *
 * The manifest registers the service in the DI container so other
 * features (review, QA, settings) can resolve it. API route handlers
 * instantiate the service directly to stay self-contained.
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { createAiClient } from "@/shared/ai/ai-client";
import { PipelineService } from "./domain/pipeline.service";
import { IngestionService } from "./domain/ingestion.service";
import { IngestionRepository } from "./data/ingestion.repository";

export const ingestionManifest: FeatureManifest = {
    id: "ingestion",
    name: "رفع ومعالجة المناهج",
    description:
        "استقبال ملفات Markdown، تشغيل خط أنابيب من خمس مراحل (تحليل → إثراء → بناء → تضمين → تحقق)، وحفظ الكتاب في المخزن.",
    defaultState: "enabled",
    routes: ["/upload"],
    apiRoutes: ["/api/upload", "/api/books/exists"],
    dependsOn: [],
    register: (c) => {
        c.register(TOKENS.IngestionRepository, () => new IngestionRepository());
        c.register(TOKENS.PipelineService, () => new PipelineService(createAiClient()));
        c.register(TOKENS.IIngestionService, () => {
            const repo = new IngestionRepository();
            const pipeline = new PipelineService(createAiClient());
            return new IngestionService(repo, pipeline);
        });
    },
};
