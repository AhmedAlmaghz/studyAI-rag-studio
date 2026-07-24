/**
 * Review service — public contract for the book-detail / publish /
 * node-edit / remediation flow.
 */
import type {
    BookDetail,
    PublishResult,
    UpdateNodeInput,
    RemediationPayload,
    ApplyRemediationResult,
} from "./types";

export interface IReviewService {
    getBookDetail(bookId: string): Promise<BookDetail>;
    publish(bookId: string, reviewerId?: string): Promise<PublishResult>;
    updateNode(bookId: string, input: UpdateNodeInput, reviewerId?: string): Promise<void>;
    applyRemediation(
        bookId: string,
        input: RemediationPayload,
    ): Promise<ApplyRemediationResult>;
}
