/**
 * Curriculum Import — Upload API route handler.
 *
 * Migrated from `src/app/api/curriculum/upload/route.ts`. The App Router file
 * now re-exports this handler so the route stays mounted at
 * `/api/curriculum/upload`.
 */
import { NextResponse } from "next/server";
import { CurriculumService } from "../domain/curriculum.service";
import type { ValidationResult } from "../core/types";

export const dynamic = "force-dynamic";

const service = new CurriculumService();

/**
 * POST /api/curriculum/upload
 *
 * Accepts a Markdown file containing a single UNIT (with YAML frontmatter
 * describing country/grade/book/unit). The unit is converted into:
 *   - 1 row in `books` (one book per unit; multiple units => multiple books)
 *   - N rows in `nodes` (one per lesson, with hierarchical path)
 *   - 1 row in `chunks` (the full unit text) for RAG retrieval
 */
export async function POST(request: Request) {
    let fd: FormData;
    try {
        fd = await request.formData();
    } catch {
        return NextResponse.json(
            { ok: false, error: "صيغة الطلب غير صالحة (يتوقع FormData)" },
            { status: 400 },
        );
    }

    const file = fd.get("file");
    if (!file || typeof file !== "object" || !("text" in file)) {
        return NextResponse.json(
            { ok: false, error: "لم يتم إرفاق ملف Markdown للمنهج" },
            { status: 400 },
        );
    }
    const fileName = (file as File).name || "curriculum.md";
    if (!/\.(md|markdown|txt)$/i.test(fileName)) {
        return NextResponse.json(
            { ok: false, error: "نوع الملف غير مدعوم — يجب أن يكون .md أو .markdown" },
            { status: 400 },
        );
    }

    const raw = await (file as File).text();

    try {
        const result = await service.save({ filename: fileName, markdown: raw });
        return NextResponse.json(result);
    } catch (e) {
        const validation = (e as Error & { validation?: ValidationResult }).validation;
        if (validation) {
            return NextResponse.json(
                {
                    ok: false,
                    error: "الملف لا يطابق صيغة المنهج المعتمدة",
                    validation,
                },
                { status: 400 },
            );
        }
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}