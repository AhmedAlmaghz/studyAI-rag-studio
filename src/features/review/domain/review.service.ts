/**
 * Review — Domain service.
 *
 * Implements {@link IReviewService} by delegating to the storage
 * repository. The legacy `publishBook`, `updateNode`, `applyRemediation`
 * functions in `@/lib/service.ts` are preserved as thin shims that
 * delegate here, so the migration is non-breaking.
 *
 * The remediation diagnostic engine lives in
 * `./remediation.service.ts`; this service is responsible for
 * *applying* a reviewer-approved fix (dedupe / relink / accept) and
 * re-validating the stored data.
 */
import { nowIso } from "@/shared/util/util";
import { runValidation } from "@/lib/pipeline";
import type { RetrievalChunk } from "@/shared/util/schemas";
import type { IReviewService } from "../core/review.interface";
import type {
    BookDetail,
    PublishResult,
    UpdateNodeInput,
    RemediationPayload,
    ApplyRemediationResult,
    BookDTO,
} from "../core/types";
import { ReviewRepository } from "../data/review.repository";

const REVIEWER = () => process.env.DEFAULT_REVIEWER_ID ?? "content-team";

export class ReviewService implements IReviewService {
    constructor(private readonly repo: ReviewRepository = new ReviewRepository()) { }

    async getBookDetail(bookId: string): Promise<BookDetail> {
        return this.repo.getBookDetail(bookId);
    }

    /** Approve & publish: flip to published + activate this version (atomic). */
    async publish(bookId: string, reviewerId: string = REVIEWER()): Promise<PublishResult> {
        const book = await this.repo.getBook(bookId);
        if (!book) return { ok: false, reason: "الكتاب غير موجود" };
        const errors = book.findings.filter((f) => f.level === "error");
        if (errors.length) return { ok: false, reason: "لا يمكن النشر: فشل في تحققات المرحلة (هـ)" };

        // re-validate current nodes/chunks before publishing (structural gate; lite
        // chunks carry no vector here, so checkEmbedding=false).
        const nodes = await this.repo.listNodes(bookId);
        const liteChunks = await this.repo.listChunks(bookId);
        const missingEmbed = liteChunks.some((c) => !c.hasEmbedding);
        const v = runValidation(nodes, liteChunks as unknown as RetrievalChunk[], false);
        if (missingEmbed) return { ok: false, reason: "بعض المقاطع بلا متجه — أعد التضمين أولًا" };
        if (v.errors.length) return { ok: false, reason: `تحقق النشر فشل: ${v.errors[0]}` };

        // Version ID format is `${bookId}#v${version}` — the single canonical format
        // used everywhere versions are stored/looked up (postgres.ts, firestore.ts).
        await this.repo.setActiveVersion(bookId, `${bookId}#v${book.version}`, reviewerId);
        await this.repo.appendAudit({
            bookId,
            reviewerId,
            action: "book.publish",
            diff: { version: book.version },
        });
        // mark published by re-saving book with published status
        await this.repo.saveProcessingResult({
            book: { ...book, status: "published", reviewerId, updatedAt: nowIso() },
            nodes: [],
            chunks: [],
            stages: [],
            findings: book.findings,
        });
        return { ok: true };
    }

    /** Manual edit of a node — flags needsReEmbedding when text-affecting fields change. */
    async updateNode(
        bookId: string,
        input: UpdateNodeInput,
        reviewerId: string = REVIEWER(),
    ): Promise<void> {
        const patch = input.patch;
        const textChanged =
            patch.title !== undefined ||
            patch.content !== undefined ||
            patch.type !== undefined;
        await this.repo.updateNode(
            bookId,
            input.nodeId,
            { ...patch, needsReEmbedding: textChanged ? true : patch.needsReEmbedding },
            reviewerId,
        );
    }

    /** Apply a reviewer-approved auto-fix, then re-validate and update the book. */
    async applyRemediation(
        bookId: string,
        input: RemediationPayload,
    ): Promise<ApplyRemediationResult> {
        const book = await this.repo.getBook(bookId);
        if (!book) {
            return { applied: false, summary: "الكتاب غير موجود", remainingErrors: 0 };
        }

        let summary = "";
        if (input.kind === "dedupe_chunks") {
            const removeChunkIds = (input.payload.removeChunkIds as string[]) ?? [];
            await this.repo.deleteChunks(bookId, removeChunkIds);
            summary = `حُذف ${removeChunkIds.length} مقطع مكرر.`;
        } else if (input.kind === "relink_orphan") {
            const nodeId = input.payload.nodeId as string;
            const newParentId = (input.payload.newParentId as string | null) ?? null;
            await this.repo.updateNode(bookId, nodeId, { parentId: newParentId }, REVIEWER());
            summary = "أُعيد ربط العقدة بالجذر.";
        } else if (input.kind === "accept") {
            summary = "قُبل كتحذير.";
        } else {
            return { applied: false, summary: "نوع إصلاح غير معروف", remainingErrors: 0 };
        }

        // re-validate the (mutated) stored data
        const nodes = await this.repo.listNodes(bookId);
        const chunks = await this.repo.listChunks(bookId);
        const v = runValidation(nodes, chunks as unknown as RetrievalChunk[], false);
        const errors = v.findings.filter((f) => f.level === "error");
        const newStatus = errors.length ? "failed" : "needs_review";
        const nextStatus: BookDTO["status"] =
            book.status === "published" && !errors.length ? "published" : newStatus;
        await this.repo.updateBookStatus(bookId, {
            findings: v.findings,
            status: nextStatus,
            errorSummary: errors.length ? errors[0].message : null,
        });
        await this.repo.appendAudit({
            bookId,
            reviewerId: REVIEWER(),
            action: `remediate.${input.kind}`,
            diff: input.payload,
        });
        summary += errors.length
            ? ` لا تزال ${errors.length} أخطاء بحاجة لمعالجة.`
            : " التحقق نظيف الآن — يمكن النشر.";
        return { applied: true, summary, remainingErrors: errors.length };
    }
}
