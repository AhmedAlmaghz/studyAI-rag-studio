/**
 * Storage Admin — Feature manifest.
 *
 * Owns the operator-only endpoints that keep the storage layer
 * healthy: drift scan, on-demand re-embed, retention cleanup, and
 * FTS schema migration. None of these have a UI; they are
 * scheduled jobs (cron / Cloud Task) or admin-only buttons.
 *
 * Depends on: ingestion (reembed + retention rely on the same
 * version-aware write path), review (drift scan reuses the
 * `needsReEmbedding` flag set by the review service).
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { StorageAdminService } from "./domain/storage-admin.service";

export const storageAdminManifest: FeatureManifest = {
    id: "storage",
    name: "إدارة التخزين",
    description:
        "صحة التخزين: مسح الانحراف (drift scan)، إعادة تضمين معلّقة، تنظيف النسخ القديمة، وترقية بنية FTS. تُستدعى من مهام مجدولة أو أزرار إدارية.",
    defaultState: "enabled",
    routes: [],
    apiRoutes: [
        "/api/jobs/drift",
        "/api/jobs/reembed",
        "/api/jobs/retention",
        "/api/schema-migration",
    ],
    dependsOn: ["ingestion", "review"],
    register: (c) => {
        c.register("IStorageAdminService" as never, () => new StorageAdminService());
    },
};
