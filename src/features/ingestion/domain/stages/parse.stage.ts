/**
 * Stage A — parse.
 *
 * Re-export shim. The actual implementation lives in `@/lib/pipeline`,
 * and the per-stage files exist so callers can reason about the pipeline
 * as a sequence of explicit stages without reaching into the legacy
 * module directly.
 *
 * Inputs: raw markdown files.
 * Outputs: a `ParsedDocument` (sections + tree) per file, plus flat
 *          `RawSection[]` ready for enrichment.
 */
export { parseMarkdown, flattenSections, type RawSection, type ParsedDocument } from "@/lib/markdown";
