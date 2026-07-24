export type FeatureId =
    | "ingestion"
    | "storage"
    | "search"
    | "review"
    | "qa"
    | "question-bank"
    | "curriculum"
    | "settings"
    | "auth";

export type FeatureState = "enabled" | "disabled" | "maintenance";

export interface FeatureManifest {
    id: FeatureId;
    name: string;
    description: string;
    defaultState: FeatureState;
    routes: string[];
    apiRoutes: string[];
    dependsOn: FeatureId[];
    register?: (container: import("../di/container").DIContainer) => void;
}