/**
 * Upload + processing endpoint.
 *
 * We use an API route (not a server action) for file uploads: it is
 * immune to server-action origin/CSRF quirks behind proxies, surfaces
 * real errors as JSON, and gives full control over FormData parsing.
 *
 * Instantiates the feature's services directly (mirrors the pattern used
 * by `search.route.ts` and `curriculum/upload.route.ts` — the DI
 * container is the canonical wiring for app code, while API handlers
 * construct their own services to stay testable and self-contained).
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { IngestionService } from "../domain/ingestion.service";

export const dynamic = "force-dynamic";

const service = new IngestionService();

export async function POST(request: Request) {
    let fd: FormData;
    try {
        fd = await request.formData();
    } catch {
        return NextResponse.json(
            { ok: false, error: "صيغة الطلب غير صالحة" },
            { status: 400 },
        );
    }

    const countryId = String(fd.get("countryId") ?? "");
    const gradeId = String(fd.get("gradeId") ?? "");
    const subjectId = String(fd.get("subjectId") ?? "");
    const title = String(fd.get("title") ?? "").trim();
    const mode = (
        String(fd.get("mode") ?? "bump") === "incremental" ? "incremental" : "bump"
    ) as "bump" | "incremental";

    const rawFiles = fd.getAll("files");
    const files = await Promise.all(
        rawFiles
            .filter(
                (f): f is File => typeof f === "object" && "text" in f && (f as File).size > 0,
            )
            .map(async (f) => ({ fileName: f.name, content: await f.text() })),
    );

    if (!countryId || !gradeId || !subjectId || !title) {
        return NextResponse.json(
            { ok: false, error: "بيانات الكتاب غير مكتملة (الدولة/الصف/المادة/العنوان مطلوبة)" },
            { status: 400 },
        );
    }
    if (!files.length) {
        return NextResponse.json(
            { ok: false, error: "لم يتم رفع أي ملف Markdown" },
            { status: 400 },
        );
    }

    try {
        const result = await service.processUpload({
            countryId,
            gradeId,
            subjectId,
            title,
            files,
            mode,
        });
        revalidatePath("/");
        revalidatePath("/books");
        revalidatePath(`/books/${result.bookId}`);
        return NextResponse.json({ ok: true, ...result });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
