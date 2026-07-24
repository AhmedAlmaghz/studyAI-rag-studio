"use client";

import { Badge, Card } from "@/shared/ui/ui";
import type { ChunkHit, Results } from "./types";

export function StatsPanel({ results }: { results: Results }) {
    const stats = results.stats;
    const sourceCounts = countSources([
        ...(results.chunks ?? results.chunkHits ?? []),
    ]);
    const fts = sourceCounts["keyword"] ?? 0;
    const vec = sourceCounts["semantic"] ?? 0;
    const both = sourceCounts["both"] ?? 0;

    return (
        <Card>
            <p className="mb-2 text-xs font-semibold text-slate-500">إحصائيات البحث</p>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <Stat label="الوضع المطلوب" value={results.mode} />
                <Stat label="الوضع المُنفَّذ" value={results.modeUsed} />
                <Stat
                    label="وقت البحث"
                    value={`${results.searchTimeMs ?? results.tookMs ?? 0} مللي ثانية`}
                />
                <Stat label="إجمالي النتائج" value={String(results.total ?? 0)} />
                {stats?.totalCandidatesFetched != null ? (
                    <Stat label="مرشّحون مختارون" value={String(stats.totalCandidatesFetched)} />
                ) : null}
                {stats?.totalAfterFilter != null ? (
                    <Stat label="بعد الفلترة" value={String(stats.totalAfterFilter)} />
                ) : null}
                {stats?.totalWithEmbeddings != null ? (
                    <Stat label="بمتجهات" value={String(stats.totalWithEmbeddings)} />
                ) : null}
                {stats?.emptyOrShortEmbeddings != null ? (
                    <Stat label="بدون متجه" value={String(stats.emptyOrShortEmbeddings)} />
                ) : null}
                {stats?.backend ? (
                    <Stat
                        label="وسيط البحث الدلالي"
                        value={stats.backend === "vector_index" ? "Vector Index" : "In-Memory"}
                    />
                ) : null}
            </dl>
            {(results.modeUsed === "hybrid" || results.modeUsed === "semantic") ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500">المصادر:</span>
                    <Badge tone="blue">FTS: {fts}</Badge>
                    <Badge tone="violet">Vector: {vec}</Badge>
                    {both > 0 ? <Badge tone="green">مشترك: {both}</Badge> : null}
                </div>
            ) : null}
        </Card>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-[11px] text-slate-500">{label}</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-800">{value}</dd>
        </div>
    );
}

/** Count how many chunk hits came from each source (and from BOTH). */
export function countSources(
    hits: ChunkHit[],
): { keyword: number; semantic: number; both: number } {
    let kw = 0;
    let sem = 0;
    let both = 0;
    for (const h of hits) {
        const sources = h.sources ?? [];
        const hasKw = sources.includes("keyword");
        const hasSem = sources.includes("semantic");
        if (hasKw && hasSem) both++;
        else if (hasKw) kw++;
        else if (hasSem) sem++;
        else kw++; // No sources => keyword-only path.
    }
    return { keyword: kw, semantic: sem, both };
}
