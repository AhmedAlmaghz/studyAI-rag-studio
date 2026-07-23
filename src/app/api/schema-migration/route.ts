import { NextResponse } from "next/server";
import { planSchemaMigration } from "@/lib/reembedding";
import { runFtsMigration } from "@/lib/fts-migration";

export const dynamic = "force-dynamic";

/**
 * Schema-migration endpoint.
 *
 * GET  — returns the embedding schema-migration re-embedding plan (Section 8.B),
 *        unchanged from before.
 * POST — runs the Phase 2 FTS infrastructure migration (idempotent): adds the
 *        `search_text` columns, backfills them, and creates the FTS5 virtual
 *        tables (SQLite) or GIN expression indexes (Postgres). Safe to call
 *        repeatedly; each step reports ok/skipped/error.
 */
export async function GET() {
  return NextResponse.json(planSchemaMigration("v2"));
}

export async function POST() {
  try {
    const report = await runFtsMigration();
    const hasError = report.steps.some((s) => s.status === "error");
    return NextResponse.json(report, { status: hasError ? 500 : 200 });
  } catch (e) {
    return NextResponse.json(
      { error: "FTS migration failed", detail: (e as Error).message },
      { status: 500 },
    );
  }
}
