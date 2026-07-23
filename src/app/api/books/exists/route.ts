import { NextResponse } from "next/server";
import { checkBookExists } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Existing-book pre-check for the upload UI (bump vs incremental). */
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
  const res = await checkBookExists({
    countryId: body.countryId,
    gradeId: body.gradeId,
    subjectId: body.subjectId,
    title: body.title,
  });
  return NextResponse.json({ ok: true, ...res });
}
