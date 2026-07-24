import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { SearchService } from "./domain/search.service";
import { SearchRepository } from "./data/search.repository";
import { getRepository } from "@/shared/storage";
import { createAiClient } from "@/shared/ai/ai-client";

/**
 * Search feature manifest.
 *
 * Registers `ISearchService` in the DI container and declares the routes
 * this feature owns (`/search` and `/api/search`). It has no soft
 * dependencies on other features — it only uses shared infra.
 */
export const searchManifest: FeatureManifest = {
    id: "search",
    name: "البحث",
    description: "البحث الهجين في المحتوى (keyword + semantic + hybrid RRF)",
    defaultState: "enabled",
    routes: ["/search"],
    apiRoutes: ["/api/search"],
    dependsOn: [],
    register: (c) => {
        c.register(TOKENS.ISearchService, () => {
            const repo = new SearchRepository(getRepository());
            const ai = createAiClient();
            return new SearchService(repo, ai);
        });
    },
};
