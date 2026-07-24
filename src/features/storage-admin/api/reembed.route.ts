/**
 * Storage Admin — On-demand re-embedding worker (Section 8.C).
 *
 * Triggered by a button in the dashboard or by a Cloud Task.
 * Processes only chunks flagged `needsReEmbedding=true` (manually
 * edited nodes), NOT the whole book.
 */
import { NextResponse } from "next/server";
import { StorageAdminService } from "../domain/storage-admin.service";

export const dynamic = "force-dynamic";

const service = new StorageAdminService();

export async function POST(request: Request) {
    let bookId = "";
    try {
        const body = (await request.json()) as { bookId?: string };
        bookId = body.bookId ?? "";
    } catch {
        return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 });
    }
    if (!bookId) {
        return NextResponse.json({ ok: false, error: "bookId required" }, { status: 400 });
    }
    const res = await service.reembed(bookId);
    return NextResponse.json({ ok: true, ...res });
}
