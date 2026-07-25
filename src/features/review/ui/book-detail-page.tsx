import { notFound } from "next/navigation";
import { getBookDetail } from "@/lib/service";
import { NODE_TYPE_LABELS_AR } from "@/shared/util/domain";
import ReviewTree, { type TreeNodeDTO } from "./review-tree";
import PublishControls from "./publish-controls";
import QaPanel from "@/features/qa/ui/qa-panel";
import RemediationPanel from "./remediation-panel";
import { diagnoseFindings } from "@/lib/remediation";
import { Card, SectionTitle, StatusBadge, Badge } from "@/shared/ui/ui";
import { runValidation } from "@/lib/pipeline";
import type { RetrievalChunk } from "@/shared/util/schemas";
import type { NodeType } from "@/shared/util/domain";

export const dynamic = "force-dynamic";

export default async function BookDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const detail = await getBookDetail(id);
    if (!detail.book) notFound();

    const { book, nodes, chunks, stages, versions, audit } = detail;

    // Re-run the validation gate on the stored data so the publish button can be gated.
    // We cast the lite chunks to RetrievalChunk here ONLY for the gate; the original
    // lite-chunk array is what we hand to the remediation panel below.
    const gate = runValidation(
        nodes,
        chunks as unknown as RetrievalChunk[],
        false, // lite chunks have no vector here
    );
    const hasErrors = book.findings.some((f) => f.level === "error");

    // Project the raw nodes to the shape the review tree expects. We can't
    // recover the original `rawBefore` once the user has saved edits, so
    // we fall back to the current `content` and rely on the publish gate
    // to surface drift via `needsReEmbedding`.
    const treeNodes: TreeNodeDTO[] = nodes.map((n) => ({
        id: n.id,
        type: (n.type as NodeType) ?? "section",
        typeLabel: NODE_TYPE_LABELS_AR[(n.type as NodeType) ?? "section"] ?? n.type,
        title: n.title,
        content: n.content,
        rawBefore: n.content,
        pageNumber: n.pageNumber,
        order: n.order,
        parentId: n.parentId,
        path: n.path,
        tags: n.tags ?? [],
        needsReEmbedding: !!book.findings.some(
            (f) => f.level === "warning" && (f.code === "EMBEDDING_DIM" || f.code === "STALE_EMBEDDING"),
        ),
    }));

    // Count chunks still pending re-embedding (heuristic: if the
    // storage is up-to-date the validation gate reports no warnings).
    const pendingReembedCount = gate.findings.filter((f) => f.level === "warning").length;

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
                        {nodes.length} عقدة · {chunks.length} مقطع ·{" "}
                        <Badge tone="violet">{book.embeddingVersion}</Badge>
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <PublishControls
                        bookId={book.id}
                        status={book.status}
                        blocked={hasErrors || gate.findings.some((f) => f.level === "error")}
                        pendingReembedCount={pendingReembedCount}
                    />
                </div>
            </header>

            <div className="grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                    <SectionTitle>شجرة المحتوى</SectionTitle>
                    {treeNodes.length === 0 ? (
                        <p className="text-sm text-slate-500">لا توجد عُقد بعد.</p>
                    ) : (
                        <ReviewTree bookId={book.id} nodes={treeNodes} />
                    )}
                </Card>

                <div className="space-y-6">
                    <Card>
                        <SectionTitle>مراحل المعالجة</SectionTitle>
                        <ul className="space-y-1 text-sm">
                            {stages.map((s, i) => (
                                <li key={`${s.stage}-${i}`} className="flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-2">
                                        <Badge tone={s.status === "ok" ? "emerald" : s.status === "failed" ? "rose" : "slate"}>
                                            {s.stage}
                                        </Badge>
                                        <span className="text-slate-500">{s.message ?? ""}</span>
                                    </span>
                                    <span className="text-xs text-slate-400">{s.durationMs}ms</span>
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card>
                        <SectionTitle>إصلاح المشاكل</SectionTitle>
                        <RemediationPanel
                            bookId={book.id}
                            items={diagnoseFindings(
                                gate.findings,
                                nodes,
                                chunks,
                            )}
                        />
                    </Card>

                    <Card>
                        <SectionTitle>الإصدارات</SectionTitle>
                        <ul className="space-y-1 text-sm">
                            {(versions as Array<{ versionId: string; version: number; isActive: boolean; chunkCount: number; createdAt?: string }>).map((v) => (
                                <li key={v.versionId} className="flex items-center justify-between">
                                    <span>v{v.version}</span>
                                    <span className="text-xs text-slate-500">
                                        {v.chunkCount} مقطع{v.isActive ? " · نشط" : ""}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card>
                        <SectionTitle>سجل المراجعة</SectionTitle>
                        <ul className="space-y-1 text-xs text-slate-500">
                            {(audit as Array<{ id?: string; reviewerId: string; action: string; createdAt: string }>).slice(0, 12).map((a, idx) => (
                                <li key={a.id ?? `audit-${idx}-${a.createdAt}`}>
                                    {a.createdAt} — {a.reviewerId} — {a.action}
                                </li>
                            ))}
                        </ul>
                    </Card>
                </div>
            </div>

            <Card>
                <SectionTitle>تقييم الجودة (QA)</SectionTitle>
                <QaPanel bookId={book.id} />
            </Card>
        </div>
    );
}
