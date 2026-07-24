/**
 * QA API route — `/api/qa/[id]`
 *
 * Two modes:
 *   POST /api/qa/{bookId}            → generate + save 50 reference questions
 *   GET  /api/qa/{bookId}?run=true   → embed each question (RETRIEVAL_QUERY)
 *                                       and measure hit-rate@5 against
 *                                       expectedPath using stored chunk
 *                                       vectors.
 */
import { NextResponse } from "next/server";
import { QaService } from "../../../domain/qa.service";

export const dynamic = "force-dynamic";

const service = new QaService();

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const res = await service.regenerate(id);
    if (!res.ok) {
        return NextResponse.json(res, { status: 404 });
    }
    return NextResponse.json(res);
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const res = await service.runEvaluation(id);
    if (!res.ok) {
        return NextResponse.json(res, { status: 404 });
    }
    return NextResponse.json(res);
}
