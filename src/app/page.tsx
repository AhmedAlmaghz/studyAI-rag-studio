import Link from "next/link";
import { listAllBooks, listRecentJobs } from "@/lib/service";
import { aiMode, AI_INFO } from "@/lib/ai";
import { currentBackend } from "@/lib/storage";
import { STAGE_NAMES, STAGE_LABELS_AR } from "@/lib/domain";
import { Card, StatCard, StatusBadge, Badge, SectionTitle } from "@/components/ui";
import LoadSampleButton from "./LoadSampleButton";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const books = await listAllBooks();
  const jobs = await listRecentJobs(10);
  const backend = currentBackend();
  const ai = aiMode();

  const totalNodes = books.reduce((s, b) => s + (b.stats.nodeCount ?? 0), 0);
  const totalChunks = books.reduce((s, b) => s + (b.stats.chunkCount ?? 0), 0);
  const totalTokens = books.reduce((s, b) => s + (b.stats.embeddingTokens ?? 0), 0);
  const warnings = books.reduce((s, b) => s + (b.stats.warningCount ?? 0), 0);

  const byStatus: Record<string, number> = {};
  for (const b of books) byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;

  const recent = [...books]
    .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
    .slice(0, 8);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">لوحة التحكم والمراقبة</h1>
          <p className="mt-1 text-sm text-slate-500">
            حالة معالجة المناهج وحفظها في مخزن جاهز للإنتاج للاستهلاك عبر نظام RAG هجين.
          </p>
        </div>
        {books.length === 0 ? (
          <LoadSampleButton />
        ) : (
          <Link href="/upload" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
            ⬆ رفع كتاب
          </Link>
        )}
        <div className="flex flex-wrap gap-2">
          <Badge tone={backend === "firestore" ? "green" : "blue"}>
            التخزين:{" "}
            {backend === "firestore"
              ? "Firestore (Admin SDK)"
              : backend === "sqlite"
                ? "SQLite (تطوير محلي)"
                : "PostgreSQL (إنتاج)"}
          </Badge>
          <Badge tone={ai === "live" ? "green" : "amber"}>
            الذكاء الاصطناعي: {ai === "live" ? "Gemini مباشر" : "Mock حتمي"}
          </Badge>
          <Badge tone="violet">gemini-embedding-2 · 1536</Badge>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="الكتب" value={books.length} tone="blue" />
        <StatCard label="العقد" value={totalNodes} tone="violet" />
        <StatCard label="مقاطع الاسترجاع" value={totalChunks} tone="emerald" />
        <StatCard label="توكن التضمين" value={totalTokens.toLocaleString("ar-EG")} tone="amber" />
        <StatCard label="تحذيرات" value={warnings} tone="rose" />
      </section>

      <Card>
        <SectionTitle sub="خمس مراحل مستقلة قابلة لإعادة التشغيل منفردة عند الفشل">
          خط أنابيب المعالجة
        </SectionTitle>
        <ol className="flex flex-wrap items-center gap-2">
          {STAGE_NAMES.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white">
                {String.fromCharCode(1571 + (i === 0 ? 0 : i))} {i + 1}. {STAGE_LABELS_AR[s]}
              </span>
              {i < STAGE_NAMES.length - 1 ? <span className="text-slate-300">←</span> : null}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-500">
          التفكيك (مجاني) ← الإثراء الدلالي (LLM) ← بناء الشجرة والمقاطع ← التضمين
          (gemini-embedding-2 · dim=1536 · RETRIEVAL_DOCUMENT) ← التحقق الصارم (Zod) ← الحفظ.
        </p>
      </Card>

      <Card>
        <SectionTitle sub="آخر الكتب المعالجة وحالتها">الكتب</SectionTitle>
        {recent.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            لا توجد كتب بعد. ابدأ برفع ملف Markdown من{" "}
            <Link href="/upload" className="font-medium text-blue-600 underline">
              صفحة الرفع
            </Link>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
                  <th className="py-2 font-medium">الكتاب</th>
                  <th className="py-2 font-medium">الحالة</th>
                  <th className="py-2 font-medium">الإصدار</th>
                  <th className="py-2 font-medium">العقد</th>
                  <th className="py-2 font-medium">المقاطع</th>
                  <th className="py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {recent.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="py-2.5">
                      <p className="font-medium text-slate-800">{b.title}</p>
                      <p className="text-xs text-slate-400">
                        {b.countryId} / {b.gradeId} / {b.subjectId}
                      </p>
                    </td>
                    <td className="py-2.5"><StatusBadge status={b.status} /></td>
                    <td className="py-2.5 text-slate-600">v{b.version}</td>
                    <td className="py-2.5 text-slate-600">{b.stats.nodeCount}</td>
                    <td className="py-2.5 text-slate-600">{b.stats.chunkCount}</td>
                    <td className="py-2.5">
                      <Link href={`/books/${b.id}`} className="text-blue-600 hover:underline">
                        مراجعة ←
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-3 text-xs text-slate-500">
          الحالة حسب التصنيف:{" "}
          {Object.entries(byStatus).map(([k, v]) => (
            <span key={k} className="ml-2">
              <StatusBadge status={k} /> {v}
            </span>
          ))}
        </div>
      </Card>

      <Card>
        <SectionTitle sub="سجل مهام المعالجة وإعادة الفهرسة (Queue log) — ingestion · drift · reembed · retention">
          آخر المهام
        </SectionTitle>
        {jobs.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400">لا توجد مهام بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
                  <th className="py-2 font-medium">النوع</th>
                  <th className="py-2 font-medium">الكتاب</th>
                  <th className="py-2 font-medium">الحالة</th>
                  <th className="py-2 font-medium">النتيجة</th>
                  <th className="py-2 font-medium">التوقيت</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className="border-b border-slate-100">
                    <td className="py-2"><Badge tone="slate">{j.type}</Badge></td>
                    <td className="py-2 font-mono text-xs text-slate-500">
                      {j.bookId === "*" ? "كل الكتب" : j.bookId.slice(0, 8)}
                    </td>
                    <td className="py-2">
                      <Badge tone={j.status === "ok" || j.status === "done" ? "green" : j.status === "needs_review" || j.status === "flagged" ? "amber" : "slate"}>
                        {j.status}
                      </Badge>
                    </td>
                    <td className="py-2 text-xs text-slate-500">{JSON.stringify(j.result).slice(0, 60)}</td>
                    <td className="py-2 text-xs text-slate-400">{new Date(j.createdAt).toLocaleString("ar")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-center text-xs text-slate-400">
        Embedding config — model: {AI_INFO.embeddingModel} · dims: {AI_INFO.dimensions} · task:{" "}
        {AI_INFO.taskIngestion} · schema: v1
      </p>
    </div>
  );
}
