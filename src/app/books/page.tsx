import Link from "next/link";
import { listAllBooks } from "@/lib/service";
import { Card, StatusBadge, SectionTitle, Badge } from "@/components/ui";
import type { BookStatus } from "@/lib/domain";
import DeleteBookButton from "./DeleteBookButton";

export const dynamic = "force-dynamic";

const FILTERS: BookStatus[] = [
  "processing",
  "needs_review",
  "published",
  "needs_reembedding",
  "failed",
];

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const filter = sp.status;
  const all = await listAllBooks();
  const books = filter ? all.filter((b) => b.status === filter) : all;

  const counts: Record<string, number> = {};
  for (const b of all) counts[b.status] = (counts[b.status] ?? 0) + 1;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">الكتب والمراقبة</h1>
          <p className="mt-1 text-sm text-slate-500">
            حالة كل كتاب، سجل الأخطاء، والإحصاءات عبر مراحل المعالجة.
          </p>
        </div>
        <Link href="/upload" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
          ⬆ رفع كتاب جديد
        </Link>
      </header>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/books"
          className={`rounded-full px-3 py-1 text-xs font-medium ${!filter ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
        >
          الكل ({all.length})
        </Link>
        {FILTERS.map((s) => (
          <Link
            key={s}
            href={`/books?status=${s}`}
            className={`rounded-full px-3 py-1 text-xs font-medium ${filter === s ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            <StatusBadge status={s} /> ({counts[s] ?? 0})
          </Link>
        ))}
      </div>

      {books.length === 0 ? (
        <Card>
          <p className="py-10 text-center text-sm text-slate-500">لا توجد كتب بهذه الحالة.</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {books.map((b) => {
            const stagesOk =
              (b.stats.chunkCount ?? 0) > 0;
            return (
              <Card key={b.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link href={`/books/${b.id}`} className="font-bold text-slate-900 hover:underline">
                      {b.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {b.countryId} / {b.gradeId} / {b.subjectId} · v{b.version}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                  <Metric label="العقد" value={b.stats.nodeCount} />
                  <Metric label="المقاطع" value={b.stats.chunkCount} />
                  <Metric label="متوسط الطول" value={b.stats.avgChunkLength} />
                  <Metric label="التحذيرات" value={b.stats.warningCount} />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                  <span>embeddingVersion: <Badge tone="violet">{b.embeddingVersion}</Badge></span>
                  <span>توكن: {b.stats.embeddingTokens?.toLocaleString("ar-EG") ?? 0}</span>
                </div>

                {b.errorSummary ? (
                  <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    ⚠ {b.errorSummary}
                  </p>
                ) : stagesOk ? (
                  <p className="mt-3 text-xs text-emerald-600">✓ اجتاز مراحل المعالجة</p>
                ) : null}

                <div className="mt-4 flex items-center justify-between gap-2">
                  <Link
                    href={`/books/${b.id}`}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    مراجعة وتفاصيل
                  </Link>
                  <DeleteBookButton bookId={b.id} title={b.title} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <p className="text-lg font-bold text-slate-800">{value ?? 0}</p>
      <p className="text-[10px] text-slate-400">{label}</p>
    </div>
  );
}
