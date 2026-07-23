import { NextResponse } from "next/server";
import { reembedPending } from "@/lib/service";

export const dynamic = "force-dynamic";

/**
 * On-demand re-embedding worker entrypoint (Section 8.C). Triggered by a button
 * in the dashboard or by a Cloud Task. Processes only chunks flagged
 * needsReEmbedding=true (manually edited nodes), NOT the whole book.
 * Designed to run OUTSIDE an HTTP request lifecycle for large jobs.
 */
export async function POST(request: Request) {
  let bookId = "";
  try {
    const body = (await request.json()) as { bookId?: string };
    bookId = body.bookId ?? "";
  } catch {
    return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
  }
  if (!bookId) return NextResponse.json({ ok: false, error: "bookId required" }, { status: 400 });
  const res = await reembedPending(bookId);
  return NextResponse.json({ ok: true, ...res });
}
