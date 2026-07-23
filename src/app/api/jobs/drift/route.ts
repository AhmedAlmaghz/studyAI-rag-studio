import { NextResponse } from "next/server";
import { runDriftCheck } from "@/lib/service";

export const dynamic = "force-dynamic";

/**
 * Silent-drift prevention job (Section 8.D). Intended to be invoked by a
 * scheduled job / cron. Scans every retrieval chunk for a missing or
 * version-mismatched embedding and returns the list for re-embedding queueing.
 */
export async function POST() {
  const res = await runDriftCheck();
  return NextResponse.json({ ok: true, ...res });
}

export async function GET() {
  const res = await runDriftCheck();
  return NextResponse.json({ ok: true, ...res });
}
