/**
 * Stage E — validate.
 *
 * Structural validation: orphan nodes, dangling chunks, empty content,
 * embedding drift. Re-exports the canonical `runValidation` so callers
 * can run a single stage in isolation (e.g. the re-embed / publish gates).
 */
export { runValidation, type ValidationResult } from "@/lib/pipeline";
