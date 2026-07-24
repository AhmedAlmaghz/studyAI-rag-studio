/**
 * Re-export shim — `src/lib/remediation.ts` is now a thin delegate to
 * the `features/review` module. New code should import directly from
 * `@/features/review/...`; this shim is kept for backwards
 * compatibility during the migration.
 */
export {
  diagnoseFindings,
} from "@/features/review/domain/remediation.legacy-bridge";
export type {
  RemediationItem,
  AutoFixKind,
} from "@/features/review/core/types";
