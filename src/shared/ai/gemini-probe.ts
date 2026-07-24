import { EMBEDDING_MODEL, EMBEDDING_DIMENSIONS } from "@/core/config/embedding.config";

/**
 * REST-based Gemini probe (uses the Generative Language REST API directly so we
 * get CRYSTAL-CLEAR diagnostics: is the key valid? which embedding models can it
 * access? is gemini-embedding-2 among them? does the embedding call succeed?).
 * The SDK (@google/genai) is still used for the real pipeline; this is for the
 * Settings "test" action so the admin sees the exact problem, never just "failed".
 */
export interface ProbeResult {
    keyValid: boolean;
    modelsCount: number;
    embeddingModels: string[]; // model names containing "embedding"
    embedding2Available: boolean;
    embeddingOk: boolean;
    embeddingDims: number | null;
    error: string | null;
    statusCode: number | null;
}

const BASE = "https://generativelanguage.googleapis.com/v1beta";

/** fetch with an AbortController timeout so the probe never hangs for 60s. */
async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 45_000): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        return await fetch(url, { ...init, signal: ctrl.signal });
    } finally {
        clearTimeout(timer);
    }
}

export async function probeGemini(apiKey: string): Promise<ProbeResult> {
    const fail = (r: Partial<ProbeResult>): ProbeResult => ({
        keyValid: false,
        modelsCount: 0,
        embeddingModels: [],
        embedding2Available: false,
        embeddingOk: false,
        embeddingDims: null,
        error: null,
        statusCode: null,
        ...r,
    });

    // 1) Verify the key + enumerate available models.
    let listRes: Response;
    try {
        listRes = await fetchWithTimeout(`${BASE}/models?key=${encodeURIComponent(apiKey)}&pageSize=200`);
    } catch (e) {
        return fail({ error: `تعذّر الوصول لشبكة Google: ${e instanceof Error ? e.message : String(e)}` });
    }
    if (!listRes.ok) {
        const txt = await listRes.text().catch(() => "");
        return fail({
            statusCode: listRes.status,
            error: `المفتاح غير صالح أو غير مفعّل (HTTP ${listRes.status}). ${extractApiError(txt)}`,
        });
    }
    const listData = (await listRes.json()) as { models?: Array<{ name?: string }> };
    const models = listData.models ?? [];
    const embeddingModels = models
        .map((m) => m.name ?? "")
        .filter((n) => /embedding/i.test(n))
        .sort();
    const embedding2Available = models.some((m) => m.name === `models/${EMBEDDING_MODEL}`);

    // 2) Try the real embedding call (RETRIEVAL_DOCUMENT, dim=1536).
    let embRes: Response;
    try {
        embRes = await fetchWithTimeout(
            `${BASE}/models/${EMBEDDING_MODEL}:embedContent?key=${encodeURIComponent(apiKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: `models/${EMBEDDING_MODEL}`,
                    content: { parts: [{ text: "اختبار اتصال المناهج" }] },
                    taskType: "RETRIEVAL_DOCUMENT",
                    outputDimensionality: EMBEDDING_DIMENSIONS,
                }),
            },
            90_000,
        );
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const isTimeout = /aborted|timeout|deadline/i.test(msg);
        return fail({
            keyValid: true,
            modelsCount: models.length,
            embeddingModels,
            embedding2Available,
            error: isTimeout
                ? `انتهت مهلة الاتصال بـ Gemini (شبكة بطيئة/محجوبة). حاول مرة أخرى، أو إن استمر — استخدم بيئة اتصال أسرع بـ Google.`
                : `نداء التضمين فشل: ${msg}`,
        });
    }
    if (!embRes.ok) {
        const txt = await embRes.text().catch(() => "");
        return {
            keyValid: true,
            modelsCount: models.length,
            embeddingModels,
            embedding2Available,
            embeddingOk: false,
            embeddingDims: null,
            statusCode: embRes.status,
            error: `التضمين فشل (HTTP ${embRes.status}) للنموذج ${EMBEDDING_MODEL}. ${extractApiError(txt)}${!embedding2Available
                    ? " — النموذج gemini-embedding-2 غير متاح لمفتاحك. الأنواع المتاحة: " + embeddingModels.join(", ")
                    : ""
                }`,
        };
    }
    const embData = (await embRes.json()) as { embedding?: { values?: number[] } };
    const values = embData.embedding?.values ?? [];
    return {
        keyValid: true,
        modelsCount: models.length,
        embeddingModels,
        embedding2Available,
        embeddingOk: values.length === EMBEDDING_DIMENSIONS,
        embeddingDims: values.length,
        error: values.length === EMBEDDING_DIMENSIONS ? null : `بُعد غير متوقع: ${values.length}`,
        statusCode: 200,
    };
}

/** Extract the human-readable message from a Gemini REST error body. */
function extractApiError(body: string): string {
    try {
        const j = JSON.parse(body) as { error?: { message?: string; status?: string; code?: number } };
        return j.error?.message ?? body.slice(0, 200);
    } catch {
        return body.slice(0, 200);
    }
}