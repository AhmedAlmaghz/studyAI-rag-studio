/**
 * Remediation diagnostic engine — public contract.
 *
 * The engine is a pure function over the book's stored data: given
 * the validation findings, the nodes, and the chunks, it produces a
 * list of `RemediationItem` with location, instructions, and (where
 * safe) a proposed auto-fix.
 */
import type { ContentNode, ValidationFinding } from "@/shared/util/schemas";
import type { LiteChunk } from "@/shared/storage/types";
import type { RemediationItem } from "./types";

export interface IRemediationService {
    diagnose(
        findings: ValidationFinding[],
        nodes: ContentNode[],
        chunks: LiteChunk[],
    ): RemediationItem[];
}
