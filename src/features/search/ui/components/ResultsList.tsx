"use client";

import type { ChunkHit, NodeHit, SearchMode } from "./types";
import { ChunkResultCard } from "./ChunkResultCard";
import { NodeResultCard } from "./NodeResultCard";

export function ResultsList({
    chunkHits,
    nodeHits,
    query,
    mode,
}: {
    chunkHits: ChunkHit[];
    nodeHits: NodeHit[];
    query: string;
    mode: SearchMode;
}) {
    return (
        <div className="space-y-6">
            {/* Node results (titles/sections) — listed first per spec. */}
            {nodeHits.length ? (
                <section>
                    <h2 className="mb-2 text-xs font-semibold text-slate-500">
                        عناوين وأقسام مطابقة <span className="text-slate-400">({nodeHits.length})</span>
                    </h2>
                    <div className="space-y-2">
                        {nodeHits.map((h) => (
                            <NodeResultCard key={h.nodeId} hit={h} query={query} />
                        ))}
                    </div>
                </section>
            ) : null}

            {/* Chunk results */}
            {chunkHits.length ? (
                <section>
                    <h2 className="mb-2 text-xs font-semibold text-slate-500">
                        {mode === "semantic" ? "أقرب المقاطع (دلالياً)" : "مقاطع مطابقة"}{" "}
                        <span className="text-slate-400">({chunkHits.length})</span>
                    </h2>
                    <div className="space-y-2">
                        {chunkHits.map((h) => (
                            <ChunkResultCard key={h.chunkId} hit={h} query={query} mode={mode} />
                        ))}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
