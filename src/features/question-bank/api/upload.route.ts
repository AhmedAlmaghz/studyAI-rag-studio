/**
 * Question Bank — Upload API route handler.
 *
 * Migrated from `src/app/api/question-bank/upload/route.ts`. The App Router
 * file now re-exports this handler so the route stays mounted at
 * `/api/question-bank/upload`.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { QuestionBankService } from "../domain/question-bank.service";

export const dynamic = "force-dynamic";

const service = new QuestionBankService();

/**
 * POST /api/question-bank/upload
 *
 * Accepts a multipart/form-data payload with:
 *   - file: the .json question bank file
 *   - countryId?: target country (default "ye")
 *   - gradeId?: target grade (default "g12_sc")
 *
 * The body is validated via Zod *before* any DB write, then inserted in a
 * single transaction (subject + sections + questions upsert).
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
            { ok: false, error: "لم يتم إرفاق ملف JSON لبنك الأسئلة" },
            { status: 400 },
        );
    }
    const fileName = (file as File).name || "questions.json";
    if (!/\.json$/i.test(fileName)) {
        return NextResponse.json(
            { ok: false, error: "نوع الملف غير مدعوم — يجب أن يكون .json" },
            { status: 400 },
        );
    }
    const countryId = String(fd.get("countryId") ?? "ye");
    const gradeId = String(fd.get("gradeId") ?? "g12_sc");

    let json: string;
    try {
        json = await (file as File).text();
    } catch (e) {
        return NextResponse.json(
            {
                ok: false,
                error: `تعذّر قراءة الملف: ${e instanceof Error ? e.message : String(e)}`,
            },
            { status: 400 },
        );
    }

    let parsed;
    try {
        parsed = service.parseJson(json);
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 400 },
        );
    }

    try {
        const result = await service.importJson(parsed, { countryId, gradeId });
        revalidatePath("/question-bank");
        revalidatePath("/books");
        return NextResponse.json({
            ok: true,
            fileName,
            subject: {
                id: parsed.subject_id,
                name: parsed.subject_name,
                code: parsed.subject_code,
            },
            result,
        });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}