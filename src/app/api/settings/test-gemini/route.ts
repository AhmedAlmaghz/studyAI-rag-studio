import { NextResponse } from "next/server";
import { saveSettings } from "@/lib/settings";
import { probeGemini } from "@/lib/gemini-probe";

export const dynamic = "force-dynamic";

/**
 * Diagnose a Gemini API key: validity, available embedding models, and a real
 * embedding call. On SUCCESS the key is persisted too (so AI flips to "live").
 * Returns rich, actionable diagnostics — never just "failed".
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { geminiApiKey?: string };
  const key = (body.geminiApiKey ?? "").trim();
  if (!key) {
    return NextResponse.json(
      { ok: false, error: "لم يُدخل مفتاح. اكتب مفتاح Gemini API أو احفظ المفتاح الموجود أولاً." },
      { status: 400 },
    );
  }

  const probe = await probeGemini(key);

  if (probe.embeddingOk) {
    // Persist the working key so aiMode() reports "live" everywhere.
    await saveSettings({ geminiApiKey: key });
  }

  return NextResponse.json(
    {
      ok: probe.embeddingOk,
      error: probe.error,
      diagnostics: {
        keyValid: probe.keyValid,
        modelsCount: probe.modelsCount,
        embeddingModels: probe.embeddingModels,
        embedding2Available: probe.embedding2Available,
        embeddingDims: probe.embeddingDims,
        statusCode: probe.statusCode,
      },
      message: probe.embeddingOk
        ? `✅ اتصال ناجح — gemini-embedding-2 أعاد متجهاً بـ ${probe.embeddingDims} بُعداً، وتم حفظ المفتاح وتفعيل الذكاء الاصطناعي.`
        : null,
    },
    { status: probe.embeddingOk ? 200 : 400 },
  );
}
