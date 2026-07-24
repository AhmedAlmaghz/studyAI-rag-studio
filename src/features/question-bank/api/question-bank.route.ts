/**
 * Question Bank — API route handlers.
 *
 * Migrated from `src/app/api/question-bank/route.ts`. The App Router file now
 * re-exports these handlers so the route stays mounted at `/api/question-bank`.
 */
import { NextResponse } from "next/server";
import { QuestionBankService } from "../domain/question-bank.service";

export const dynamic = "force-dynamic";

const service = new QuestionBankService();

/**
 * GET /api/question-bank?subjectId=...
 *
 * If `subjectId` is set, returns the sections + questions for that bank
 * (capped). Otherwise returns the list of all banks (with counters).
 */
export async function GET(request: Request) {
    const url = new URL(request.url);
    const subjectId = url.searchParams.get("subjectId");

    try {
        if (subjectId) {
            const [sections, questions] = await Promise.all([
                service.listSections(subjectId),
                service.list({ subjectId, limit: 1000 }),
            ]);
            return NextResponse.json({ ok: true, sections, questions });
        }
        const banks = await service.listBanks();
        return NextResponse.json({ ok: true, banks });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}

/**
 * DELETE /api/question-bank?subjectId=...
 *
 * Removes a whole question bank (subject + sections + questions) in a single
 * transaction.
 */
export async function DELETE(request: Request) {
    const url = new URL(request.url);
    const subjectId = url.searchParams.get("subjectId");
    if (!subjectId) {
        return NextResponse.json(
            { ok: false, error: "subjectId مطلوب" },
            { status: 400 },
        );
    }
    try {
        await service.deleteSubject(subjectId);
        return NextResponse.json({ ok: true });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}