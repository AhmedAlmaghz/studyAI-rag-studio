import { NextResponse } from "next/server";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { processUpload } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Seeds a sample book so the studio is populated on first run. */
export async function POST() {
  const samplePath = resolve(process.cwd(), "public/samples/math-g6-u1.md");
  if (!existsSync(samplePath)) {
    return NextResponse.json({ ok: false, error: "sample file not found" }, { status: 404 });
  }
  const content = readFileSync(samplePath, "utf8");
  try {
    const res = await processUpload({
      countryId: "sa",
      gradeId: "g6",
      subjectId: "math",
      title: "الرياضيات للصف السادس",
      files: [{ fileName: "math-g6-u1.md", content }],
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
