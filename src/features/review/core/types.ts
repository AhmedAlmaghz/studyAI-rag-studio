/**
 * Review & Remediation — Core types.
 *
 * Public shapes consumed by the review UI and the remediation API:
 *   - `BookDetail` — server-side aggregated view of a book (book +
 *     nodes + chunks + stages + versions + audit).
 *   - `PublishResult` — outcome of `publishBook`.
 *   - `RemediationItem` — actionable item produced by the diagnostic
 *     engine (mirrors the legacy shape in `@/lib/remediation`).
 *   - `AutoFixKind` — the three remediation actions the reviewer can
 *     approve: dedupe chunks, relink orphan, accept-as-warning.
 */
import type { ContentNode, StageResult, ValidationFinding } from "@/shared/util/schemas";
import type { BookDTO, LiteChunk } from "@/shared/storage/types";

export interface BookDetail {
    book: BookDTO | null;
    nodes: ContentNode[];
    chunks: LiteChunk[];
    stages: StageResult[];
    versions: unknown[];
    audit: unknown[];
}

export interface PublishResult {
    ok: boolean;
    reason?: string;
}

export interface UpdateNodeInput {
    nodeId: string;
    patch: Partial<ContentNode>;
}

export interface RemediationPayload {
    kind: string;
    payload: Record<string, unknown>;
}

export interface ApplyRemediationResult {
    applied: boolean;
    summary: string;
    remainingErrors: number;
}

export type AutoFixKind = "dedupe_chunks" | "relink_orphan" | "accept";

export interface RemediationItem {
    key: string;
    code: string;
    level: "error" | "warning";
    title: string;
    diagnosis: string;
    instructions: string;
    location: {
        nodeTitle: string | null;
        nodePath: string | null;
        sourceLines: string | null;
        preview: string | null;
    };
    autoFix: {
        kind: AutoFixKind;
        label: string;
        consequence: string;
        payload: Record<string, unknown>;
    } | null;
}

export interface IDiagnoseResult {
    items: RemediationItem[];
    byKey: Map<string, RemediationItem>;
}

export type { BookDTO, ContentNode, StageResult, ValidationFinding, LiteChunk };
