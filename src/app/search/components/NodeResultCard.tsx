"use client";

import Link from "next/link";
import { Badge } from "@/components/ui";
import type { NodeHit } from "./types";
import { highlightPlain, highlightSnippet } from "./highlight";

export function NodeResultCard({
    hit,
    query,
}: {
    hit: NodeHit;
    query: string;
}) {
    return (
        <Link
            href={`/books/${hit.bookId}#node-${encodeURIComponent(hit.nodeId)}`}
            className="block rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300"
        >
            <div className="flex items-center justify-between gap-2">
                <span
                    className="truncate text-sm font-semibold text-slate-800"
                    dangerouslySetInnerHTML={{ __html: highlightPlain(hit.title, query) }}
                />
                <div className="flex shrink-0 items-center gap-1">
                    <Badge tone="slate">{hit.type}</Badge>
                    {hit.pageNumber != null ? <Badge tone="slate">ص{hit.pageNumber}</Badge> : null}
                    <Badge tone="slate">score: {hit.score.toFixed(2)}</Badge>
                </div>
            </div>
            {hit.snippet ? (
                <p
                    className="mt-1.5 line-clamp-2 text-xs text-slate-500"
                    dangerouslySetInnerHTML={{
                        __html: highlightSnippet(hit.content, hit.snippet, hit.matchPositions, query),
                    }}
                />
            ) : null}
            {hit.path ? (
                <span className="mt-1 block font-mono text-[10px] text-slate-400">{hit.path}</span>
            ) : null}
        </Link>
    );
}