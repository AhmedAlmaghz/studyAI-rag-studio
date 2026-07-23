import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { updateNode } from "@/lib/service";
import type { ContentNode } from "@/lib/schemas";

export const dynamic = "force-dynamic";

/** Manual node edit from the review UI; flags needsReEmbedding on text changes. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as {
    nodeId?: string;
    patch?: Partial<ContentNode>;
  };
  if (!body.nodeId || !body.patch) {
    return NextResponse.json({ ok: false, error: "nodeId and patch required" }, { status: 400 });
  }
  try {
    await updateNode(id, body.nodeId, body.patch);
    revalidatePath(`/books/${id}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
