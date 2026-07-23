import { NextResponse } from "next/server";
import { getFirebaseSaJson } from "@/lib/settings";
import {
  testFirebaseConnection,
  setRuntimeServiceAccount,
  type ServiceAccount,
} from "@/lib/firebase";

export const dynamic = "force-dynamic";

function normalize(json: string): ServiceAccount | { error: string } {
  try {
    const parsed = JSON.parse(json) as Record<string, string>;
    const projectId = parsed.project_id ?? parsed.projectId;
    const clientEmail = parsed.client_email ?? parsed.clientEmail;
    const privateKeyRaw = parsed.private_key ?? parsed.privateKey;
    if (!projectId || !clientEmail || !privateKeyRaw) {
      return { error: "الملف ناقص (project_id / client_email / private_key). تأكد أنه ملف المفتاح من Firebase." };
    }
    return {
      projectId,
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, "\n"),
    };
  } catch {
    return { error: "صيغة JSON غير صالحة" };
  }
}

/**
 * Test the Firebase connection. Accepts the downloaded service-account JSON
 * (raw shape with project_id/client_email/private_key) and validates BEFORE
 * persisting, so the admin gets immediate feedback.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { firebaseSaJson?: string };
  try {
    const source = body.firebaseSaJson ?? getFirebaseSaJson() ?? "";
    if (source.trim()) {
      const sa = normalize(source);
      if ("error" in sa) {
        return NextResponse.json({ ok: false, error: sa.error }, { status: 400 });
      }
      setRuntimeServiceAccount(sa);
    }
    const res = await testFirebaseConnection();
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
