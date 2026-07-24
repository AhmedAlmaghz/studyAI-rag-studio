import { AppError } from "./base-error";

export class FeatureDisabledError extends AppError {
    constructor(featureId: string) {
        super(`Feature "${featureId}" is disabled`, "FEATURE_DISABLED", 503, { featureId });
    }
}