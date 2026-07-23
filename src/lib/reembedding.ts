import type { ContentNode, RetrievalChunk } from "@/lib/schemas";
import { EMBEDDING_SCHEMA_VERSION } from "@/config/embedding.config";

/**
 * Re-embedding strategy (Section 8). Pure planning + vector-reuse helpers; the
 * service layer performs the actual embedding calls and persistence.
 */

export type ReembedAction = "reuse" | "reembed";

export interface IncrementalPlan {
  total: number;
  reuse: number; // unchanged -> vector copied from old (ZERO api cost)
  reembed: number; // changed/new -> must call gemini-embedding-2
  removed: number; // present in old, gone in new
  estimatedApiCalls: number;
  estimatedCostNote: string;
  rows: { chunkId: string; contentHash: string; action: ReembedAction; oldChunkId: string | null }[];
}

/* (A) Content-change re-embedding: diff by contentHash before any API call. */
export function planIncremental(
  newChunks: RetrievalChunk[],
  oldByHash: Map<string, RetrievalChunk>,
): IncrementalPlan {
  const rows = newChunks.map((c) => {
    const old = oldByHash.get(c.contentHash);
    return {
      chunkId: c.chunkId,
      contentHash: c.contentHash,
      action: old ? ("reuse" as ReembedAction) : ("reembed" as ReembedAction),
      oldChunkId: old?.chunkId ?? null,
    };
  });
  const reuse = rows.filter((r) => r.action === "reuse").length;
  const reembed = rows.length - reuse;
  const removed = [...oldByHash.keys()].filter((h) => !newChunks.some((c) => c.contentHash === h)).length;
  return {
    total: newChunks.length,
    reuse,
    reembed,
    removed,
    estimatedApiCalls: reembed,
    estimatedCostNote: `${reembed} مقطع بحاجة لإعادة التضمين · ${reuse} مقطع يعاد استخدام متجهه (تكلفة API صفر)`,
    rows,
  };
}

/** Copy the embedding from the matching old chunk for every "reuse" row. */
export function applyVectorReuse(
  newChunks: RetrievalChunk[],
  oldByHash: Map<string, RetrievalChunk>,
): { chunks: RetrievalChunk[]; reused: number } {
  let reused = 0;
  const chunks = newChunks.map((c) => {
    const old = oldByHash.get(c.contentHash);
    if (old && old.embedding.length === 1536) {
      reused++;
      return { ...c, embedding: old.embedding, embeddingVersion: EMBEDDING_SCHEMA_VERSION };
    }
    return c;
  });
  return { chunks, reused };
}

/* (B) Schema migration — never overwrite; spin up a parallel collection. */
export interface MigrationPlan {
  from: string;
  to: string;
  newCollection: string;
  steps: string[];
}
export function planSchemaMigration(target: string = "v2"): MigrationPlan {
  return {
    from: EMBEDDING_SCHEMA_VERSION,
    to: target,
    newCollection: `retrievalChunks_${target}`,
    steps: [
      `1) إنشاء مجموعة منفصلة ${`retrievalChunks_${target}`} مع فهرس Firestore Vector جديد (dimension مطابق للنموذج الجديد).`,
      "2) تشغيل عملية إعادة تضمين كاملة عبر Worker منفصل (Queue/Cloud Task) — ليست ضمن طلب HTTP واحد لتفادي الـ Timeout.",
      `3) إبقاء retrievalChunks_${EMBEDDING_SCHEMA_VERSION} نشطة حتى اجتياز تطبيق أندرويد لاختبارات الجودة على ${`retrievalChunks_${target}`}.`,
      `4) تحديث embedding.config.ts وترقية EMBEDDING_SCHEMA_VERSION إلى "${target}".`,
      "5) عدم خلط مقاطع النسختين في نفس استعلام البحث إطلاقاً.",
    ],
  };
}

/* (C) On-demand re-embedding for manually edited nodes (needsReEmbedding=true). */
export function collectPendingReembed(chunks: RetrievalChunk[], nodes: ContentNode[]): RetrievalChunk[] {
  const pendingNodeIds = new Set(nodes.filter((n) => n.needsReEmbedding).map((n) => n.id));
  return chunks.filter((c) => pendingNodeIds.has(c.sourceNodeId));
}

/* (D) Silent-drift prevention — scheduled job input. */
export interface DriftFinding {
  id: string;
  reason: string;
  level: "error" | "warning";
}
export function detectDrift(
  chunks: Array<Partial<RetrievalChunk> & { chunkId: string }>,
  activeVersion: string = EMBEDDING_SCHEMA_VERSION,
): DriftFinding[] {
  const out: DriftFinding[] = [];
  for (const c of chunks) {
    if (!c.embedding || !Array.isArray(c.embedding) || c.embedding.length === 0) {
      out.push({ id: c.chunkId, reason: "مقطع بدون متجه (missing embedding)", level: "error" });
    } else if (c.embedding.length !== 1536) {
      out.push({ id: c.chunkId, reason: `بُعد متجه خاطئ: ${c.embedding.length}`, level: "error" });
    } else if (c.embeddingVersion && c.embeddingVersion !== activeVersion) {
      out.push({
        id: c.chunkId,
        reason: `embeddingVersion=${c.embeddingVersion} ≠ النشط ${activeVersion}`,
        level: "warning",
      });
    }
  }
  return out;
}
