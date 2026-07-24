/**
 * Legacy bridge — re-exports the diagnostic function under the
 * original name `diagnoseFindings` so callers that import it from
 * `@/lib/remediation` keep working unchanged.
 *
 * New code should use the {@link RemediationService} class via the DI
 * container.
 */
import { RemediationService } from "./remediation.service";
import type { ContentNode, ValidationFinding } from "@/shared/util/schemas";
import type { LiteChunk } from "@/shared/storage/types";

const _service = new RemediationService();

/** @deprecated Use `RemediationService.diagnose` via DI. */
export function diagnoseFindings(
    findings: ValidationFinding[],
    nodes: ContentNode[],
    chunks: LiteChunk[],
) {
    return _service.diagnose(findings, nodes, chunks);
}
