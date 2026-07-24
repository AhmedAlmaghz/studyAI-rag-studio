import { NextResponse } from "next/server";
import { IS_SQLITE } from "@/shared/db/dialect";
import { isFirestoreConfigured, resolveServiceAccount } from "@/shared/ai/firebase";
import {
    describeSettings,
    getActiveBackend,
    saveSettings,
} from "../domain/settings.service";

export const dynamic = "force-dynamic";

export async function GET() {
    const sa = resolveServiceAccount();
    const desc = await describeSettings();
    return NextResponse.json({
        ok: true,
        activeBackend: getActiveBackend(),
        sqlDialect: IS_SQLITE ? "sqlite" : "postgres",
        firestore: {
            configured: isFirestoreConfigured(),
            hasSettings: !!sa,
            projectId: sa?.projectId ?? null,
            fromFile: desc.hasFile,
            fileProjectId: desc.fileProjectId,
        },
        envHints: {
            hasServiceAccountJson: !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
            hasSplitEnv: !!(
                process.env.FIREBASE_PROJECT_ID &&
                process.env.FIREBASE_CLIENT_EMAIL &&
                process.env.FIREBASE_PRIVATE_KEY
            ),
            hasAdc: !!process.env.GOOGLE_APPLICATION_CREDENTIALS,
            databaseUrl: !!process.env.DATABASE_URL,
            geminiKey: !!process.env.GEMINI_API_KEY,
        },
    });
}

export async function PUT(request: Request) {
    const body = (await request.json().catch(() => ({}))) as {
        activeBackend?: "firestore" | "postgres" | "sqlite";
        firebaseSaJson?: string | null;
        geminiApiKey?: string | null;
        geminiLlmModel?: string | null;
    };
    try {
        await saveSettings(body);
        return NextResponse.json({ ok: true, ...(await describeSettings()) });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
