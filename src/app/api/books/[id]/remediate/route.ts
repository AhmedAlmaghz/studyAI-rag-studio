import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { applyRemediation } from "@/lib/service";

export const dynamic = "force-dynamic";

/**
 * Apply a reviewer-approved auto-fix (dedupe / relink / accept) and re-validate.
 * The client ALWAYS shows the consequence and requires approval before calling.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    kind?: string;
    payload?: Record<string, unknown>;
  };
  if (!body.kind) {
    return NextResponse.json({ ok: false, error: "kind required" }, { status: 400 });
  }
  try {
    const res = await applyRemediation(id, body.kind, body.payload ?? {});
    revalidatePath(`/books/${id}`);
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
