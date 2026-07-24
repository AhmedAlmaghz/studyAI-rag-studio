"use client";

import Link from "next/link";
import { Badge } from "@/shared/ui/ui";
import type { ChunkHit, SearchMode } from "./types";
import { SECTION_LABELS } from "./types";
import { highlightSnippet, sourceLabel, sourceTone } from "./highlight";

export function ChunkResultCard({
    hit,
    query,
    mode,
}: {
    hit: ChunkHit;
    query: string;
    mode: SearchMode;
}) {
    const snippet = hit.snippet ?? hit.text;
    const html = highlightSnippet(hit.text, hit.snippet, hit.matchPositions, query);
    const sources = hit.sources ?? [];
    return (
        <Link
            href={`/books/${hit.bookId}?chunk=${encodeURIComponent(hit.chunkId)}`}
            className="block rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-slate-800">{hit.bookTitle}</span>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                    <Badge tone="blue">{SECTION_LABELS[hit.sectionType] ?? hit.sectionType}</Badge>
                    {hit.pageNumber != null ? <Badge tone="slate">ص{hit.pageNumber}</Badge> : null}
                    {sources.length > 0
                        ? sources.map((s) => (
                            <Badge key={s} tone={sourceTone(s)}>
                                {sourceLabel(s)}
                            </Badge>
                        ))
                        : null}
                    <Badge tone="slate">score: {hit.score.toFixed(2)}</Badge>
                    {mode === "semantic" ? (
                        <Badge tone="violet">{Math.round(hit.score * 100)}%</Badge>
                    ) : null}
                </div>
            </div>
            <p
                className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600"
                dangerouslySetInnerHTML={{ __html: html }}
            />
            {hit.keywords.length ? (
                <div className="mt-2 flex flex-wrap gap-1">
                    {hit.keywords.slice(0, 5).map((k) => (
                        <span
                            key={k}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
                        >
                            {k}
                        </span>
                    ))}
                </div>
            ) : null}
            {/* Hidden copy of the snippet for screen readers / SEO when server snippet is empty. */}
            {hit.snippet ? (
                <span className="sr-only">مقتطف: {snippet}</span>
            ) : null}
        </Link>
    );
}
