/**
 * Review & Remediation — Feature manifest.
 *
 * Owns the book-detail view, manual node edits, the publish gate, and
 * the remediation engine that turns validation findings into
 * actionable items.
 *
 * Depends on: storage (read/write), ingestion (validation).
 * Reviewed-by: storage-admin (drift / reembed react to published
 *              status changes here).
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { ReviewService } from "./domain/review.service";
import { RemediationService } from "./domain/remediation.service";
import { ReviewRepository } from "./data/review.repository";

export const reviewManifest: FeatureManifest = {
    id: "review",
    name: "المراجعة والإصلاح",
    description:
        "لوحة مراجعة الكتاب: عرض شجرة المحتوى، تحرير العقد، بوابة النشر، ومحرك إصلاح يحوّل أخطاء التحقق إلى عناصر قابلة للتنفيذ مع إصلاحات تلقائية آمنة.",
    defaultState: "enabled",
    routes: ["/books"],
    apiRoutes: ["/api/books/[id]", "/api/books/[id]/publish", "/api/books/[id]/node", "/api/books/[id]/remediate"],
    dependsOn: ["ingestion"],
    register: (c) => {
        c.register(TOKENS.ReviewRepository, () => new ReviewRepository());
        c.register(TOKENS.IRemediationService, () => new RemediationService());
        c.register(TOKENS.IReviewService, () => {
            const repo = new ReviewRepository();
            return new ReviewService(repo);
        });
    },
};
