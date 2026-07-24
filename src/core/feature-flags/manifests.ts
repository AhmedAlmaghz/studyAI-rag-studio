import { featureFlagRegistry } from "./registry";
import { curriculumManifest } from "@/features/curriculum/manifest";
import { questionBankManifest } from "@/features/question-bank/manifest";
import { settingsManifest } from "@/features/settings/manifest";
import { searchManifest } from "@/features/search/manifest";
import { ingestionManifest } from "@/features/ingestion/manifest";
import { qaManifest } from "@/features/qa/manifest";
import { reviewManifest } from "@/features/review/manifest";
import { authManifest } from "@/features/auth/manifest";
import { storageAdminManifest } from "@/features/storage-admin/manifest";

/** Register all feature manifests once at application startup.
 *
 * Topological order (leaf features first, dependents later):
 *   1. questionBank  — no feature deps
 *   2. curriculum    — no feature deps
 *   3. settings      — no feature deps
 *   4. search        — no feature deps (reads storage directly)
 *   5. ingestion     — no feature deps (writes storage)
 *   6. qa            — depends on ingestion + search
 *   7. review        — depends on ingestion
 *   8. auth          — independent
 *   9. storage       — depends on ingestion + review
 */
export const allFeatureManifests = [
    questionBankManifest,
    curriculumManifest,
    settingsManifest,
    searchManifest,
    ingestionManifest,
    qaManifest,
    reviewManifest,
    authManifest,
    storageAdminManifest,
] as const;

for (const manifest of allFeatureManifests) {
    featureFlagRegistry.register(manifest);
}
