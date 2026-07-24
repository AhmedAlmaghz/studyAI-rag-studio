/**
 * Storage Admin — 30-day retention job (Section 6).
 *
 * Purges nodes and chunks of INACTIVE versions older than the
 * retention window, so old content is removed only after students
 * have had time to update their local app build.
 */
import { NextResponse } from "next/server";
import { StorageAdminService } from "../domain/storage-admin.service";

export const dynamic = "force-dynamic";

const service = new StorageAdminService();

export async function POST(request: Request) {
    let days = 30;
    try {
        const body = (await request.json()) as { retentionDays?: number };
        if (typeof body.retentionDays === "number") days = body.retentionDays;
    } catch {
        /* no body — use default */
    }
    const res = await service.retention(days);
    return NextResponse.json({ ok: true, ...res });
}
