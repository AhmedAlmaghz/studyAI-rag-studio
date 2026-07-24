/**
 * Existing-book pre-check endpoint.
 *
 * Used by the upload UI to decide whether to render the
 * bump/incremental mode chooser. Instantiates `IngestionService`
 * directly (consistent with the other feature route handlers).
 */
import { NextResponse } from "next/server";
import { IngestionService } from "../../domain/ingestion.service";

export const dynamic = "force-dynamic";

const service = new IngestionService();

export async function POST(request: Request) {
    const body = (await request.json().catch(() => ({}))) as {
        countryId?: string;
        gradeId?: string;
        subjectId?: string;
        title?: string;
    };
    if (!body.countryId || !body.gradeId || !body.subjectId || !body.title) {
        return NextResponse.json({ ok: false, error: "missing fields" }, { status: 400 });
    }
    const res = await service.checkBookExists({
        countryId: body.countryId,
        gradeId: body.gradeId,
        subjectId: body.subjectId,
        title: body.title,
    });
    return NextResponse.json({ ok: true, ...res });
}
