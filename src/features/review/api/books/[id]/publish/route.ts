/**
 * POST /api/books/[id]/publish — approve & publish a book.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ReviewService } from "../../../../domain/review.service";

export const dynamic = "force-dynamic";

const service = new ReviewService();

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    try {
        const res = await service.publish(id);
        if (res.ok) revalidatePath(`/books/${id}`);
        return NextResponse.json(res);
    } catch (e) {
        return NextResponse.json(
            { ok: false, reason: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
