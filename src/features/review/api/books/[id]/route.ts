/**
 * GET /api/books/[id] — book detail (book + nodes + chunks + stages +
 * versions + audit). Used by the book-detail review page.
 */
import { NextResponse } from "next/server";
import { ReviewService } from "../../../domain/review.service";

export const dynamic = "force-dynamic";

const service = new ReviewService();

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    try {
        const detail = await service.getBookDetail(id);
        return NextResponse.json(detail);
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
