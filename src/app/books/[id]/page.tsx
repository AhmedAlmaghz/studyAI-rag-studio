import { notFound } from "next/navigation";
import { getBookDetail } from "@/lib/service";
import { NODE_TYPE_LABELS_AR } from "@/lib/domain";
import ReviewTree from "./ReviewTree";
import PublishControls from "./PublishControls";
import QaPanel from "./QaPanel";
import RemediationPanel from "./RemediationPanel";
import { diagnoseFindings } from "@/lib/remediation";
import { Card, SectionTitle, StatusBadge, Badge } from "@/components/ui";
import { runValidation } from "@/lib/pipeline";
import type { RetrievalChunk } from "@/lib/schemas";

export const dynamic = "force-dynamic";

export default async function BookDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getBookDetail(id);
  if (!detail.book) notFound();

  const { book, nodes, chunks, stages, versions, audit } = detail;

  // Re-run the validation gate on the stored data so the publish button can be gated.
  const gate = runValidation(
    nodes,
    chunks as unknown as RetrievalChunk[],
    false, // lite chunks have no vector here
  );
  const hasErrors = book.findings.some((f) => f.level === "error");

  // Build a parent map for the tree.
  const byParent = new Map<string | null, typeof nodes>();
  for (const n of nodes) {
    const key = n.parentId;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key)!.push(n);
  }
  const roots = byParent.get(null) ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{book.title}</h1>
            <StatusBadge status={book.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {book.countryId} / {book.gradeId} / {book.subjectId} · الإصدار v{book.version} ·{" "}
            {nodes.length} عقدة · {chunks.length} مقطع · <Badge tone="violet">{book.embeddingVersion}</Badge>
          </p>
        </div>
        <PublishControls
          bookId={book.id}
          status={book.status}
          blocked={hasErrors}
          pendingReembedCount={chunks.filter((c) => c.sourceNodeId && nodes.some((n) => n.id === c.sourceNodeId && n.needsReEmbedding)).length}
        />
      </header>

      {book.errorSummary ? (
        <p className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-700">⚠ {book.errorSummary}</p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Tree view + before/after */}
        <Card className="lg:col-span-2">
          <SectionTitle sub="الشجرة الهيكلية الناتجة — عدّل أي عقدة يدويًا قبل الاعتماد، وتظهر مقارنة قبل/بعد">
            لوحة المراجعة البشرية
          </SectionTitle>
          {roots.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">لا توجد عقد.</p>
          ) : (
            <ReviewTree
              bookId={book.id}
              nodes={nodes.map((n) => ({
                id: n.id,
                type: n.type,
                typeLabel: NODE_TYPE_LABELS_AR[n.type],
                title: n.title,
                content: n.content,
                rawBefore: n.rawBefore,
                pageNumber: n.pageNumber,
                order: n.order,
                parentId: n.parentId,
                path: n.path,
                tags: n.tags,
                needsReEmbedding: n.needsReEmbedding,
              }))}
            />
          )}
        </Card>

        {/* Side panels */}
        <div className="space-y-6">
          <Card>
            <SectionTitle>مراحل المعالجة</SectionTitle>
            <ul className="space-y-2 text-sm">
              {stages.length === 0 ? <li className="text-slate-400">لا توجد سجلات.</li> : null}
              {stages.map((s, i) => (
                <li key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-slate-700">{s.stage}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">{s.itemsProcessed} عنصر</span>
                    <Badge
                      tone={s.status === "ok" ? "green" : s.status === "failed" ? "red" : s.status === "warning" ? "amber" : "slate"}
                    >
                      {s.status}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <SectionTitle sub="كل خطأ يُحدّد موقعه ومعاينة المحتوى، مع تعليمات الإصلاح وخيار إصلاح تلقائي يتطلّب موافقتك">
              نتائج التحقق والإصلاح (المرحلة هـ)
            </SectionTitle>
            <RemediationPanel
              bookId={book.id}
              items={diagnoseFindings(book.findings, nodes, chunks)}
            />
            <p className="mt-3 text-xs text-slate-400">حالة البوابة: {gate.status}</p>
          </Card>

          <Card>
            <SectionTitle>الإصدارات</SectionTitle>
            <ul className="space-y-1.5 text-sm">
              {(versions as Array<{ versionId: string; version: number; isActive: boolean; chunkCount: number; createdAt?: string }>).length === 0 ? (
                <li className="text-slate-400">لا توجد إصدارات منشورة بعد.</li>
              ) : null}
              {(versions as Array<{ versionId: string; version: number; isActive: boolean; chunkCount: number; createdAt?: string }>).map((v) => (
                <li key={v.versionId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                  <span className="text-slate-700">v{v.version}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">{v.chunkCount} مقطع</span>
                    <Badge tone={v.isActive ? "green" : "slate"}>{v.isActive ? "نشط" : "غير نشط"}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <SectionTitle>سجل التدقيق</SectionTitle>
            <ul className="space-y-1.5 text-xs">
              {(audit as Array<{ id: string; reviewerId: string; action: string; createdAt: string }>).length === 0 ? (
                <li className="text-slate-400">لا توجد إجراءات.</li>
              ) : null}
              {(audit as Array<{ id: string; reviewerId: string; action: string; createdAt: string }>).slice(0, 12).map((a) => (
                <li key={a.id} className="flex items-center justify-between border-b border-slate-100 py-1.5">
                  <span className="text-slate-600">{a.action}</span>
                  <span className="text-slate-400">
                    {a.reviewerId} · {new Date(a.createdAt).toLocaleDateString("ar")}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <QaPanel bookId={book.id} />
    </div>
  );
}
