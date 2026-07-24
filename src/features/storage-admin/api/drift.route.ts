/**
 * Storage Admin — Drift scan endpoint.
 *
 * `POST /api/jobs/drift` and `GET /api/jobs/drift`. Silent-drift
 * prevention (Section 8.D). Intended to be invoked by a scheduled
 * job / cron. Scans every retrieval chunk for a missing or
 * version-mismatched embedding.
 */
import { NextResponse } from "next/server";
import { StorageAdminService } from "../domain/storage-admin.service";

export const dynamic = "force-dynamic";

const service = new StorageAdminService();

export async function POST() {
    const res = await service.driftScan();
    return NextResponse.json({ ok: true, ...res });
}

export async function GET() {
    const res = await service.driftScan();
    return NextResponse.json({ ok: true, ...res });
}
