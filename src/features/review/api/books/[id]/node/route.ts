/**
 * POST /api/books/[id]/node — manual node edit from the review UI.
 * Flags `needsReEmbedding` when text-affecting fields change.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ReviewService } from "../../../../domain/review.service";
import type { ContentNode } from "@/shared/util/schemas";

export const dynamic = "force-dynamic";

const service = new ReviewService();

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
        nodeId?: string;
        patch?: Partial<ContentNode>;
    };
    if (!body.nodeId || !body.patch) {
        return NextResponse.json({ ok: false, error: "nodeId and patch required" }, { status: 400 });
    }
    try {
        await service.updateNode(id, { nodeId: body.nodeId, patch: body.patch });
        revalidatePath(`/books/${id}`);
        return NextResponse.json({ ok: true });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
