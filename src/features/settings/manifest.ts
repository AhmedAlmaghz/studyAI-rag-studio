import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { SettingsService } from "./domain/settings.service";
import { SettingsRepository } from "./data/settings.repository";

export const settingsManifest: FeatureManifest = {
    id: "settings",
    name: "الإعدادات",
    description: "إدارة إعدادات التطبيق والخلفيات والمفاتيح",
    defaultState: "enabled",
    routes: ["/settings"],
    apiRoutes: ["/api/settings", "/api/settings/test", "/api/settings/test-gemini"],
    dependsOn: [],
    register: (c) => {
        c.register(TOKENS.ISettingsService, () => {
            const repo = new SettingsRepository();
            return new SettingsService(repo);
        });
    },
};
