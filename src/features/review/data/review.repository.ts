/**
 * Review — Data layer.
 *
 * Thin wrapper around the storage backend that exposes only the
 * methods the review/remediation services need. Keeps the feature
 * decoupled from the concrete storage backend.
 */
import { getRepository } from "@/shared/storage";
import type { StorageRepository } from "@/shared/storage/types";
import type {
    ContentNode,
    StageResult,
    ValidationFinding,
    RetrievalChunk,
} from "@/shared/util/schemas";
import type { BookDTO, LiteChunk, BookDetail } from "../core/types";

export class ReviewRepository {
    constructor(private readonly repo: StorageRepository = getRepository()) { }

    async getBookDetail(bookId: string): Promise<BookDetail> {
        const [book, nodes, chunks, stages, versions, audit] = await Promise.all([
            this.repo.getBook(bookId),
            this.repo.listNodes(bookId),
            this.repo.listChunks(bookId),
            this.repo.listStageResults(bookId),
            this.repo.listVersions(bookId),
            this.repo.listAuditLogs(bookId),
        ]);
        return { book, nodes, chunks, stages, versions, audit };
    }

    async getBook(bookId: string): Promise<BookDTO | null> {
        return this.repo.getBook(bookId);
    }

    async listNodes(bookId: string): Promise<ContentNode[]> {
        return this.repo.listNodes(bookId);
    }

    async listChunks(bookId: string): Promise<LiteChunk[]> {
        return this.repo.listChunks(bookId);
    }

    async setActiveVersion(
        bookId: string,
        versionId: string,
        reviewerId: string,
    ): Promise<void> {
        return this.repo.setActiveVersion(bookId, versionId, reviewerId);
    }

    async saveProcessingResult(input: {
        book: BookDTO;
        nodes: ContentNode[];
        chunks: RetrievalChunk[];
        stages: StageResult[];
        findings: ValidationFinding[];
    }): Promise<void> {
        return this.repo.saveProcessingResult(input);
    }

    async updateNode(
        bookId: string,
        nodeId: string,
        patch: Partial<ContentNode>,
        reviewerId: string,
    ): Promise<void> {
        return this.repo.updateNode(bookId, nodeId, patch, reviewerId);
    }

    async updateBookStatus(
        bookId: string,
        update: { findings?: ValidationFinding[]; status?: string; errorSummary?: string | null },
    ): Promise<void> {
        return this.repo.updateBookStatus(bookId, update);
    }

    async deleteChunks(bookId: string, chunkIds: string[]): Promise<void> {
        return this.repo.deleteChunks(bookId, chunkIds);
    }

    async appendAudit(input: {
        bookId: string;
        reviewerId: string;
        action: string;
        diff: Record<string, unknown>;
    }): Promise<void> {
        return this.repo.appendAudit(input);
    }
}
