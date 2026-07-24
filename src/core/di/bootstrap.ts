import { container } from "./container";
import { TOKENS } from "./tokens";
import { logger } from "../logger/logger";
import { featureFlagRegistry } from "../feature-flags/registry";
import "../feature-flags/manifests";
import type { FeatureManifest } from "../feature-flags/types";

// This will be called after all manifests are registered.
// The optional argument is retained for existing callers; Phase 2 manifests
// are registered centrally by `feature-flags/manifests.ts`.
export function bootstrapContainer(manifests: FeatureManifest[] = featureFlagRegistry.allManifests()): void {
    // Register core infra
    container.register(TOKENS.ILogger, () => logger, "singleton");

    // Register features in topological order (dependencies first)
    // Only register enabled features
    for (const manifest of manifests) {
        if (featureFlagRegistry.isEnabled(manifest.id)) {
            logger.info(`Registering feature: ${manifest.id}`, { state: "enabled" });
            manifest.register?.(container);
        } else {
            logger.info(`Skipping disabled feature: ${manifest.id}`, {
                state: featureFlagRegistry.getState(manifest.id),
            });
        }
    }
}