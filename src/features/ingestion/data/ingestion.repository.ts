/**
 * Ingestion — Data layer.
 *
 * Thin wrapper around {@link getRepository} that exposes only the methods
 * needed by the ingestion pipeline. Keeps the feature decoupled from the
 * concrete storage backend (firestore/postgres/sqlite).
 */
import { getRepository } from "@/shared/storage";
import type { BookDTO, LiteChunk, StorageRepository } from "@/shared/storage/types";
import type { ContentNode, RetrievalChunk, StageResult, ValidationFinding } from "@/shared/util/schemas";

export class IngestionRepository {
    constructor(private readonly repo: StorageRepository = getRepository()) {}

    /** Look up a book by (country, grade, subject, title). Returns null when missing. */
    async findExisting(input: {
        countryId: string;
        gradeId: string;
        subjectId: string;
        title: string;
    }): Promise<BookDTO | null> {
        const all = await this.repo.listBooks();
        return (
            all.find(
                (b) =>
                    b.countryId === input.countryId &&
                    b.gradeId === input.gradeId &&
                    b.subjectId === input.subjectId &&
                    b.title.trim() === input.title.trim(),
            ) ?? null
        );
    }

    async getBook(bookId: string): Promise<BookDTO | null> {
        return this.repo.getBook(bookId);
    }

    async listChunks(bookId: string): Promise<LiteChunk[]> {
        return this.repo.listChunks(bookId);
    }

    /** Atomic save of a processing result (book + nodes + chunks + stages + findings). */
    async saveResult(input: {
        book: BookDTO;
        nodes: ContentNode[];
        chunks: RetrievalChunk[];
        stages: StageResult[];
        findings: ValidationFinding[];
    }): Promise<void> {
        return this.repo.saveProcessingResult(input);
    }

    backend(): "firestore" | "postgres" | "sqlite" {
        return this.repo.backend();
    }
}
