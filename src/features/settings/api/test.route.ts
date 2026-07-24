import { NextResponse } from "next/server";
import {
    getFirebaseSaJson,
    testFirebaseConnectionFromSettings,
} from "../domain/settings.service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
    const body = (await request.json().catch(() => ({}))) as {
        firebaseSaJson?: string;
    };
    try {
        const result = await testFirebaseConnectionFromSettings(
            body.firebaseSaJson ?? getFirebaseSaJson() ?? undefined,
        );
        return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    } catch (e) {
        return NextResponse.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
        );
    }
}
