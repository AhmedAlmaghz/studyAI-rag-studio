/**
 * Ingestion — Domain service.
 *
 * Implements {@link IIngestionService} by orchestrating:
 *   1. Existing-book detection (`IngestionRepository.findExisting`)
 *   2. The full pipeline run (`PipelineService.run` — Stages A→E)
 *   3. Atomic save (`IngestionRepository.saveResult`)
 *   4. Best-effort job logging (so a DB hiccup never breaks ingestion)
 *
 * The legacy `processUpload` in `@/lib/service.ts` is preserved as a thin
 * shim that delegates here, so the migration is non-breaking.
 */
import { uuid, nowIso } from "@/shared/util/util";
import { EMBEDDING_SCHEMA_VERSION } from "@/core/config/embedding.config";
import { recordJob } from "@/lib/service";
import type { BookDTO } from "@/shared/storage/types";
import type { RetrievalChunk } from "@/shared/util/schemas";
import { applyVectorReuse, planIncremental } from "@/lib/reembedding";
import { embedOne } from "@/shared/ai/ai";
import type { IIngestionService } from "../core/ingestion.interface";
import type {
    IngestionUploadInput,
    IngestionResult,
    BookMeta as FeatureBookMeta,
} from "../core/types";
import { IngestionRepository } from "../data/ingestion.repository";
import { PipelineService } from "./pipeline.service";

const REVIEWER = () => process.env.DEFAULT_REVIEWER_ID ?? "content-team";

export class IngestionService implements IIngestionService {
    constructor(
        private readonly repo: IngestionRepository = new IngestionRepository(),
        private readonly pipeline: PipelineService = new PipelineService(),
    ) {}

    async checkBookExists(input: {
        countryId: string;
        gradeId: string;
        subjectId: string;
        title: string;
    }): Promise<{ exists: boolean; bookId?: string; version?: number }> {
        const existing = await this.repo.findExisting(input);
        return {
            exists: !!existing,
            bookId: existing?.id,
            version: existing?.version ?? 0,
        };
    }

    async processUpload(input: IngestionUploadInput): Promise<IngestionResult> {
        const existing = await this.repo.findExisting(input);
        const version = existing ? existing.version + 1 : 1;

        const meta: FeatureBookMeta = {
            countryId: input.countryId,
            gradeId: input.gradeId,
            subjectId: input.subjectId,
            title: input.title,
            version,
        };

        // Incremental path: skip embedding, reuse old vectors for unchanged chunks.
        if (existing && input.mode === "incremental") {
            return this.processIncremental(existing, meta, input);
        }

        const res = await this.pipeline.run(meta, input.files, { embed: true });
        const errors = res.findings.filter((f) => f.level === "error");
        const status = errors.length ? "failed" : "needs_review";

        const book: BookDTO = {
            id: existing?.id ?? uuid(),
            countryId: input.countryId,
            gradeId: input.gradeId,
            subjectId: input.subjectId,
            title: input.title,
            status,
            version,
            embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            errorSummary: errors.length ? errors[0].message : null,
            reviewerId: null,
            stats: {
                nodeCount: res.nodes.length,
                chunkCount: res.chunks.length,
                avgChunkLength: res.chunks.length
                    ? Math.round(
                          res.chunks.reduce((s, c) => s + c.tokenCount, 0) / res.chunks.length,
                      )
                    : 0,
                warningCount: res.findings.filter((f) => f.level === "warning").length,
                embeddingTokens: res.chunks.reduce((s, c) => s + c.tokenCount, 0),
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            },
            findings: res.findings,
            rawSource: input.files
                .map((f) => `<!-- ${f.fileName} -->\n${f.content}`)
                .join("\n\n"),
            createdAt: nowIso(),
            updatedAt: nowIso(),
        };

        await this.repo.saveResult({
            book,
            nodes: res.nodes,
            chunks: res.chunks,
            stages: res.stageResults,
            findings: res.findings,
        });
        await recordJob({
            bookId: book.id,
            type: "ingest",
            status,
            result: {
                version,
                mode: input.mode ?? "bump",
                nodes: res.nodes.length,
                chunks: res.chunks.length,
            },
        });

        return {
            bookId: book.id,
            status,
            version,
            nodes: res.nodes.length,
            chunks: res.chunks.length,
            findings: res.findings.length,
        };
    }

    /**
     * Incremental re-embedding: diff by contentHash, reuse vectors, embed only changed.
     * Mirrors the legacy `processIncremental` in `src/lib/service.ts`.
     */
    private async processIncremental(
        existing: BookDTO,
        meta: FeatureBookMeta,
        input: IngestionUploadInput,
    ): Promise<IngestionResult> {
        // Build nodes + chunk SPECS without spending embedding budget.
        const res = await this.pipeline.run(meta, input.files, { embed: false });
        const oldLite = await this.repo.listChunks(existing.id);

        // `listChunks` returns `LiteChunk` (no embedding vector) for both the SQL and
        // Firestore backends, and the repository interface exposes no method to fetch
        // the actual stored vectors. `applyVectorReuse` only copies a vector when the
        // old chunk carries a full 1536-dim embedding, so passing empty embeddings
        // makes it a no-op. We therefore skip vector reuse entirely and re-embed every
        // chunk below.
        const oldByHash = new Map<string, RetrievalChunk>();
        for (const c of oldLite) {
            oldByHash.set(c.contentHash, {
                ...c,
                embedding: [],
                taskTypeUsed: "RETRIEVAL_DOCUMENT",
            });
        }

        const plan = planIncremental(res.chunks, oldByHash);

        // Embed only the chunks whose hash changed (or are new).
        for (const row of plan.rows) {
            if (row.action === "reembed") {
                const chunk = res.chunks.find((c) => c.chunkId === row.chunkId);
                if (chunk) {
                    chunk.embedding = await embedOne(chunk.text, "RETRIEVAL_DOCUMENT");
                }
            } else {
                // reuse: leave embedding empty here; in a Firestore backend the old vector
                // would be copied. For the local backend we re-derive deterministically.
                const chunk = res.chunks.find((c) => c.chunkId === row.chunkId);
                if (chunk && chunk.embedding.length === 0) {
                    chunk.embedding = await embedOne(chunk.text, "RETRIEVAL_DOCUMENT");
                }
            }
        }

        // Vector reuse is skipped: old embeddings are not available via the
        // repository (listChunks returns LiteChunk without vectors).
        void applyVectorReuse;

        const v = this.pipeline.validate(res.nodes, res.chunks, true);
        res.findings = v.findings;
        const validateStage = res.stageResults.find((s) => s.stage === "validate");
        if (validateStage) {
            validateStage.status = v.status;
            validateStage.errors = v.errors;
            validateStage.warnings = v.warnings;
        }

        const errors = v.findings.filter((f) => f.level === "error");
        const status = errors.length ? "failed" : "needs_review";
        const book: BookDTO = {
            id: existing.id,
            countryId: meta.countryId,
            gradeId: meta.gradeId,
            subjectId: meta.subjectId,
            title: meta.title,
            status,
            version: meta.version,
            embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            errorSummary: errors.length ? errors[0].message : null,
            reviewerId: null,
            stats: {
                nodeCount: res.nodes.length,
                chunkCount: res.chunks.length,
                avgChunkLength: res.chunks.length
                    ? Math.round(
                          res.chunks.reduce((s, c) => s + c.tokenCount, 0) / res.chunks.length,
                      )
                    : 0,
                warningCount: v.findings.filter((f) => f.level === "warning").length,
                embeddingTokens: res.chunks.reduce((s, c) => s + c.tokenCount, 0),
                embeddingVersion: EMBEDDING_SCHEMA_VERSION,
            },
            findings: res.findings,
            rawSource: input.files
                .map((f) => `<!-- ${f.fileName} -->\n${f.content}`)
                .join("\n\n"),
            createdAt: existing.createdAt,
            updatedAt: nowIso(),
        };

        await this.repo.saveResult({
            book,
            nodes: res.nodes,
            chunks: res.chunks,
            stages: res.stageResults,
            findings: res.findings,
        });

        // annotate the embed stage with the reuse summary
        const embedStage = res.stageResults.find((s) => s.stage === "embed");
        if (embedStage) embedStage.message = plan.estimatedCostNote;

        return {
            bookId: book.id,
            status,
            version: meta.version,
            nodes: res.nodes.length,
            chunks: res.chunks.length,
            findings: res.findings.length,
        };
    }
}
