/**
 * Re-export shim — `/api/jobs/drift` is now implemented by
 * `@/features/storage-admin/api/drift.route`. The original
 * `lib/service.ts` `runDriftCheck` is still the underlying engine;
 * this shim only delegates the HTTP layer to the feature module.
 */
export { GET, POST } from "@/features/storage-admin/api/drift.route";
