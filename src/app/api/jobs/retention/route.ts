import { NextResponse } from "next/server";
import { runRetentionCleanup } from "@/lib/service";

export const dynamic = "force-dynamic";

/**
 * 30-day retention job (Section 6). Scheduled entrypoint that purges nodes and
 * chunks of INACTIVE versions older than the retention window, so old content
 * is removed only after students have had time to update their local app build.
 */
export async function POST(request: Request) {
  let days = 30;
  try {
    const body = (await request.json()) as { retentionDays?: number };
    if (typeof body.retentionDays === "number") days = body.retentionDays;
  } catch {
    /* no body — use default */
  }
  const res = await runRetentionCleanup(days);
  return NextResponse.json({ ok: true, retentionDays: days, ...res });
}
