import { NextResponse } from "next/server";
import { probeGeminiFromSettings } from "../domain/settings.service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
    const body = (await request.json().catch(() => ({}))) as {
        geminiApiKey?: string;
    };
    const key = (body.geminiApiKey ?? "").trim();
    if (!key) {
        return NextResponse.json(
            { ok: false, error: "لم يُدخل مفتاح. اكتب مفتاح Gemini API أو احفظ المفتاح الموجود أولاً." },
            { status: 400 },
        );
    }

    const result = await probeGeminiFromSettings(key);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
