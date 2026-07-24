import { env } from "../config/env";
import type { FeatureId, FeatureState, FeatureManifest } from "./types";

export class FeatureFlagRegistry {
    private manifests = new Map<FeatureId, FeatureManifest>();
    private runtimeOverrides = new Map<FeatureId, FeatureState>();

    register(manifest: FeatureManifest): void {
        this.manifests.set(manifest.id, manifest);
    }

    getState(id: FeatureId): FeatureState {
        // 1. runtime DB override
        if (this.runtimeOverrides.has(id)) return this.runtimeOverrides.get(id)!;
        // 2. env override
        const envKey = `FEATURE_${id.toUpperCase().replace(/-/g, "_")}` as keyof typeof env;
        const envVal = env[envKey] as FeatureState | undefined;
        if (envVal) return envVal;
        // 3. manifest default
        return this.manifests.get(id)?.defaultState ?? "disabled";
    }

    isEnabled(id: FeatureId): boolean {
        return this.getState(id) === "enabled";
    }

    isMaintenance(id: FeatureId): boolean {
        return this.getState(id) === "maintenance";
    }

    isDisabled(id: FeatureId): boolean {
        return this.getState(id) === "disabled";
    }

    setRuntimeOverride(id: FeatureId, state: FeatureState): void {
        this.runtimeOverrides.set(id, state);
    }

    clearRuntimeOverride(id: FeatureId): void {
        this.runtimeOverrides.delete(id);
    }

    blockedRoutes(): string[] {
        const routes: string[] = [];
        for (const [id, manifest] of this.manifests) {
            const state = this.getState(id);
            if (state === "disabled" || state === "maintenance") {
                routes.push(...manifest.apiRoutes);
            }
        }
        return routes;
    }

    blockedUiRoutes(): string[] {
        const routes: string[] = [];
        for (const [id, manifest] of this.manifests) {
            const state = this.getState(id);
            if (state === "disabled") {
                routes.push(...manifest.routes.filter((r) => !r.startsWith("/api/")));
            }
        }
        return routes;
    }

    allManifests(): FeatureManifest[] {
        return Array.from(this.manifests.values());
    }

    getManifest(id: FeatureId): FeatureManifest | undefined {
        return this.manifests.get(id);
    }
}

export const featureFlagRegistry = new FeatureFlagRegistry();