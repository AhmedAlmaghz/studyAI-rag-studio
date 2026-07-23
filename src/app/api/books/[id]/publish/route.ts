import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { publishBook } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Approve & publish a book (version becomes active). API route for robustness. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const res = await publishBook(id);
    if (res.ok) revalidatePath(`/books/${id}`);
    return NextResponse.json(res);
  } catch (e) {
    return NextResponse.json(
      { ok: false, reason: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
