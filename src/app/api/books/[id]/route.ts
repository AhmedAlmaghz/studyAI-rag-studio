import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { deleteBook } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Delete a book and all its versions/nodes/chunks. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await deleteBook(id);
    revalidatePath("/");
    revalidatePath("/books");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
