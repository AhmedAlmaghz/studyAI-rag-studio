import { runPipeline, runValidation } from "@/lib/pipeline";
import type { PipelineResult } from "@/lib/pipeline";
import { getRepository } from "@/lib/storage";
import type { BookDTO, LiteChunk, StorageRepository } from "@/lib/storage/types";
import type { ContentNode, RetrievalChunk, StageResult, ValidationFinding, BookStats } from "@/lib/schemas";
import { EMBEDDING_SCHEMA_VERSION } from "@/config/embedding.config";
import { uuid, nowIso } from "@/lib/util";
import { planIncremental, applyVectorReuse } from "@/lib/reembedding";
import { embedOne } from "@/lib/ai";
import { db } from "@/db";
import { processingJobs } from "@/db/schema";
import { desc } from "drizzle-orm";

const REVIEWER = () => process.env.DEFAULT_REVIEWER_ID ?? "content-team";

/* ---- Processing-job queue log (admin monitoring, lives in the relational DB) ---- */
export interface JobRecord {
  id: string;
  bookId: string;
  type: string;
  status: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  error: string | null;
  createdAt: string;
}

export async function recordJob(input: {
  bookId: string;
  type: string;
  status: string;
  payload?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string | null;
}): Promise<void> {
  try {
    await db.insert(processingJobs).values({
      id: uuid(),
      bookId: input.bookId,
      type: input.type,
      status: input.status,
      payload: input.payload ?? {},
      result: input.result ?? {},
      error: input.error ?? null,
    });
  } catch (e) {
    console.error("[recordJob] failed:", e instanceof Error ? e.message : e);
    /* job logging is best-effort; never break the main flow */
  }
}

export async function listRecentJobs(limit = 12): Promise<JobRecord[]> {
  const rows = await db.select().from(processingJobs).orderBy(desc(processingJobs.createdAt)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    bookId: r.bookId,
    type: r.type,
    status: r.status,
    payload: r.payload,
    result: r.result,
    error: r.error,
    createdAt: r.createdAt.toISOString(),
  }));
}

export interface UploadInput {
  countryId: string;
  gradeId: string;
  subjectId: string;
  title: string;
  files: { fileName: string; content: string }[];
  /** If a book exists: "bump" (new version) | "incremental" (reuse vectors). */
  mode?: "bump" | "incremental";
}

function emptyStats(): BookStats {
  return {
    nodeCount: 0,
    chunkCount: 0,
    avgChunkLength: 0,
    warningCount: 0,
    embeddingTokens: 0,
    embeddingVersion: EMBEDDING_SCHEMA_VERSION,
  };
}

function buildStats(res: PipelineResult): BookStats {
  const tokens = res.chunks.reduce((s, c) => s + c.tokenCount, 0);
  return {
    nodeCount: res.nodes.length,
    chunkCount: res.chunks.length,
    avgChunkLength: res.chunks.length ? Math.round(tokens / res.chunks.length) : 0,
    warningCount: res.findings.filter((f) => f.level === "warning").length,
    embeddingTokens: tokens,
    embeddingVersion: EMBEDDING_SCHEMA_VERSION,
  };
}

async function findExisting(repo: StorageRepository, input: UploadInput): Promise<BookDTO | null> {
  const all = await repo.listBooks();
  return (
    all.find(
      (b) =>
        b.countryId === input.countryId &&
        b.gradeId === input.gradeId &&
        b.subjectId === input.subjectId &&
        b.title.trim() === input.title.trim(),
    ) ?? null
  );
}

export async function checkBookExists(input: {
  countryId: string;
  gradeId: string;
  subjectId: string;
  title: string;
}): Promise<{ exists: boolean; version: number; bookId: string | null }> {
  const repo = getRepository();
  const existing = await findExisting(repo, { ...input, files: [] });
  return {
    exists: !!existing,
    version: existing?.version ?? 0,
    bookId: existing?.id ?? null,
  };
}

export interface ProcessResult {
  bookId: string;
  status: string;
  version: number;
  stats: BookStats;
  stages: StageResult[];
  findings: ValidationFinding[];
  backend: "firestore" | "postgres" | "sqlite";
}

/** Full ingestion pipeline (Stages A→E) + atomic save. */
export async function processUpload(input: UploadInput): Promise<ProcessResult> {
  const repo = getRepository();
  const existing = await findExisting(repo, input);
  const version = existing ? existing.version + 1 : 1;

  const meta = {
    countryId: input.countryId,
    gradeId: input.gradeId,
    subjectId: input.subjectId,
    title: input.title,
    version,
  };

  // Incremental path: skip embedding, reuse old vectors for unchanged chunks.
  if (existing && input.mode === "incremental") {
    return processIncremental(repo, existing, meta, input);
  }

  const res = await runPipeline(meta, input.files, { embed: true });
  const stats = buildStats(res);
  const errors = res.findings.filter((f) => f.level === "error");
  const status = errors.length ? "failed" : "needs_review";

  const book: BookDTO = {
    id: existing?.id ?? uuid(),
    countryId: input.countryId,
    gradeId: input.gradeId,
    subjectId: input.subjectId,
    title: input.title,
    status,
    version,
    embeddingVersion: EMBEDDING_SCHEMA_VERSION,
    errorSummary: errors.length ? errors[0].message : null,
    reviewerId: null,
    stats,
    findings: res.findings,
    rawSource: input.files.map((f) => `<!-- ${f.fileName} -->\n${f.content}`).join("\n\n"),
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  await repo.saveProcessingResult({
    book: book,
    nodes: res.nodes,
    chunks: res.chunks,
    stages: res.stageResults,
    findings: res.findings,
  });
  await recordJob({
    bookId: book.id,
    type: "ingest",
    status,
    result: { version, mode: input.mode ?? "bump", nodes: res.nodes.length, chunks: res.chunks.length },
  });

  return {
    bookId: book.id,
    status,
    version,
    stats,
    stages: res.stageResults,
    findings: res.findings,
    backend: repo.backend(),
  };
}

/** Incremental re-embedding: diff by contentHash, reuse vectors, embed only changed. */
async function processIncremental(
  repo: StorageRepository,
  existing: BookDTO,
  meta: { countryId: string; gradeId: string; subjectId: string; title: string; version: number },
  input: UploadInput,
): Promise<ProcessResult> {
  // Build nodes + chunk SPECS without spending embedding budget.
  const res = await runPipeline(meta, input.files, { embed: false });
  const oldLite = await repo.listChunks(existing.id);
  // `listChunks` returns `LiteChunk` (no embedding vector) for both the SQL and
  // Firestore backends, and the repository interface exposes no method to fetch
  // the actual stored vectors. `applyVectorReuse` only copies a vector when the
  // old chunk carries a full 1536-dim embedding, so passing empty embeddings
  // makes it a no-op. We therefore skip vector reuse entirely and re-embed every
  // chunk below; the hash-based plan is still computed so the cost note reflects
  // how many chunks *would* have been reused if vectors were available.
  const oldByHash = new Map<string, RetrievalChunk>();
  for (const c of oldLite) {
    oldByHash.set(c.contentHash, {
      ...c,
      embedding: [],
      taskTypeUsed: "RETRIEVAL_DOCUMENT",
    });
  }

  const plan = planIncremental(res.chunks, oldByHash);

  // Embed only the chunks whose hash changed (or are new).
  for (const row of plan.rows) {
    if (row.action === "reembed") {
      const chunk = res.chunks.find((c) => c.chunkId === row.chunkId);
      if (chunk) {
        chunk.embedding = await embedOne(chunk.text, "RETRIEVAL_DOCUMENT");
      }
    } else {
      // reuse: leave embedding empty here; in a Firestore backend the old vector
      // would be copied. For the local backend we re-derive deterministically.
      const chunk = res.chunks.find((c) => c.chunkId === row.chunkId);
      if (chunk && chunk.embedding.length === 0) {
        chunk.embedding = await embedOne(chunk.text, "RETRIEVAL_DOCUMENT");
      }
    }
  }

  // Vector reuse is skipped: old embeddings are not available via the
  // repository (listChunks returns LiteChunk without vectors), so
  // applyVectorReuse would be a no-op. All chunks are re-embedded above.
  void applyVectorReuse;
  const v = runValidation(res.nodes, res.chunks, true);
  res.findings = v.findings;
  const validateStage = res.stageResults.find((s) => s.stage === "validate");
  if (validateStage) {
    validateStage.status = v.status;
    validateStage.errors = v.errors;
    validateStage.warnings = v.warnings;
  }

  const stats = buildStats(res);
  const errors = v.findings.filter((f) => f.level === "error");
  const status = errors.length ? "failed" : "needs_review";
  const book: BookDTO = {
    id: existing.id,
    countryId: meta.countryId,
    gradeId: meta.gradeId,
    subjectId: meta.subjectId,
    title: meta.title,
    status,
    version: meta.version,
    embeddingVersion: EMBEDDING_SCHEMA_VERSION,
    errorSummary: errors.length ? errors[0].message : null,
    reviewerId: null,
    stats,
    findings: res.findings,
    rawSource: input.files.map((f) => `<!-- ${f.fileName} -->\n${f.content}`).join("\n\n"),
    createdAt: existing.createdAt,
    updatedAt: nowIso(),
  };

  await repo.saveProcessingResult({
    book,
    nodes: res.nodes,
    chunks: res.chunks,
    stages: res.stageResults,
    findings: res.findings,
  });

  // annotate the embed stage with the reuse summary
  const embedStage = res.stageResults.find((s) => s.stage === "embed");
  if (embedStage) embedStage.message = plan.estimatedCostNote;

  return {
    bookId: book.id,
    status,
    version: meta.version,
    stats,
    stages: res.stageResults,
    findings: res.findings,
    backend: repo.backend(),
  };
}

/** Publish: flip to published + activate this version (atomic). */
export async function publishBook(bookId: string, reviewerId = REVIEWER()): Promise<{ ok: boolean; reason?: string }> {
  const repo = getRepository();
  const book = await repo.getBook(bookId);
  if (!book) return { ok: false, reason: "الكتاب غير موجود" };
  const errors = book.findings.filter((f) => f.level === "error");
  if (errors.length) return { ok: false, reason: "لا يمكن النشر: فشل في تحققات المرحلة (هـ)" };

  // re-validate current nodes/chunks before publishing (structural gate; lite
  // chunks carry no vector here, so checkEmbedding=false).
  const nodes = await repo.listNodes(bookId);
  const liteChunks = await repo.listChunks(bookId);
  const missingEmbed = liteChunks.some((c) => !c.hasEmbedding);
  const v = runValidation(nodes, liteChunks as unknown as RetrievalChunk[], false);
  if (missingEmbed) return { ok: false, reason: "بعض المقاطع بلا متجه — أعد التضمين أولًا" };
  if (v.errors.length) return { ok: false, reason: `تحقق النشر فشل: ${v.errors[0]}` };

  // Version ID format is `${bookId}#v${version}` — the single canonical format
  // used everywhere versions are stored/looked up (postgres.ts, firestore.ts).
  await repo.setActiveVersion(bookId, `${bookId}#v${book.version}`, reviewerId);
  await repo.appendAudit({ bookId, reviewerId, action: "book.publish", diff: { version: book.version } });
  // mark published by re-saving book with published status
  await repo.saveProcessingResult({
    book: { ...book, status: "published", reviewerId, updatedAt: nowIso() },
    nodes: [],
    chunks: [],
    stages: [],
    findings: book.findings,
  });
  return { ok: true };
}

/** Manual edit of a node — flags needsReEmbedding when text-affecting fields change. */
export async function updateNode(
  bookId: string,
  nodeId: string,
  patch: Partial<ContentNode>,
  reviewerId = REVIEWER(),
): Promise<void> {
  const repo = getRepository();
  const textChanged =
    patch.title !== undefined || patch.content !== undefined || patch.type !== undefined;
  await repo.updateNode(
    bookId,
    nodeId,
    { ...patch, needsReEmbedding: textChanged ? true : patch.needsReEmbedding },
    reviewerId,
  );
}

/** On-demand re-embedding of all chunks whose source node was manually edited. */
export async function reembedPending(
  bookId: string,
  reviewerId = REVIEWER(),
): Promise<{ processed: number; chunkIds: string[] }> {
  const repo = getRepository();
  const pending = await repo.listPendingReembedChunks(bookId);
  const doneIds: string[] = [];
  for (const c of pending) {
    const vec = await embedOne(c.text, "RETRIEVAL_DOCUMENT");
    await repo.updateChunkEmbedding(c.chunkId, vec, EMBEDDING_SCHEMA_VERSION);
    doneIds.push(c.chunkId);
  }
  // clear the re-embed flag on the source nodes
  const nodeIds = new Set(pending.map((c) => c.sourceNodeId));
  for (const nodeId of nodeIds) {
    await repo.updateNode(bookId, nodeId, { needsReEmbedding: false }, reviewerId);
  }
  await repo.appendAudit({
    bookId,
    reviewerId,
    action: "reembed.pending",
    diff: { count: doneIds.length },
  });
  await recordJob({
    bookId,
    type: "reembed",
    status: "done",
    result: { processed: doneIds.length },
  });
  return { processed: doneIds.length, chunkIds: doneIds };
}

/** Scheduled drift-prevention scan (Section 8.D). Drifted chunks are
 *  auto-enqueued for re-embedding by flagging their source node. */
export async function runDriftCheck(): Promise<{
  scanned: number;
  flagged: number;
  rows: unknown[];
}> {
  const repo = getRepository();
  const rows = await repo.driftScan();

  // Auto-enqueue: flag the source node of every drifted chunk so the next
  // "re-embed pending" run picks it up automatically.
  const byBook = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!byBook.has(r.bookId)) byBook.set(r.bookId, new Set());
    byBook.get(r.bookId)!.add(r.chunkId);
  }
  let flagged = 0;
  for (const [bookId, chunkIds] of byBook) {
    const lite = await repo.listChunks(bookId);
    const nodeIds = new Set<string>();
    for (const c of lite) if (chunkIds.has(c.chunkId)) nodeIds.add(c.sourceNodeId);
    for (const nodeId of nodeIds) {
      await repo.updateNode(bookId, nodeId, { needsReEmbedding: true }, "drift-detector");
      flagged++;
    }
  }
  await recordJob({
    bookId: "*",
    type: "drift",
    status: rows.length ? "flagged" : "ok",
    result: { scanned: rows.length, flagged },
  });
  return { scanned: rows.length, flagged, rows };
}

/** 30-day inactive-version retention cleanup (Section 6). */
export async function runRetentionCleanup(
  retentionDays = 30,
): Promise<{ removedVersions: number; removedChunks: number }> {
  const res = await getRepository().runRetentionCleanup(retentionDays);
  await recordJob({
    bookId: "*",
    type: "retention",
    status: "done",
    result: { retentionDays, ...res },
  });
  return res;
}

export interface BookDetail {
  book: BookDTO | null;
  nodes: ContentNode[];
  chunks: LiteChunk[];
  stages: StageResult[];
  versions: unknown[];
  audit: unknown[];
}

export async function getBookDetail(bookId: string): Promise<BookDetail> {
  const repo = getRepository();
  const [book, nodes, chunks, stages, versions, audit] = await Promise.all([
    repo.getBook(bookId),
    repo.listNodes(bookId),
    repo.listChunks(bookId),
    repo.listStageResults(bookId),
    repo.listVersions(bookId),
    repo.listAuditLogs(bookId),
  ]);
  return { book, nodes, chunks, stages, versions, audit };
}

/** Apply a reviewer-approved auto-fix, then re-validate and update the book. */
export async function applyRemediation(
  bookId: string,
  kind: string,
  payload: Record<string, unknown>,
): Promise<{ applied: boolean; summary: string; remainingErrors: number }> {
  const repo = getRepository();
  const book = await repo.getBook(bookId);
  if (!book) return { applied: false, summary: "الكتاب غير موجود", remainingErrors: 0 };

  let summary = "";
  if (kind === "dedupe_chunks") {
    const removeChunkIds = (payload.removeChunkIds as string[]) ?? [];
    await repo.deleteChunks(bookId, removeChunkIds);
    summary = `حُذف ${removeChunkIds.length} مقطع مكرر.`;
  } else if (kind === "relink_orphan") {
    const nodeId = payload.nodeId as string;
    const newParentId = (payload.newParentId as string | null) ?? null;
    await repo.updateNode(bookId, nodeId, { parentId: newParentId }, REVIEWER());
    summary = "أُعيد ربط العقدة بالجذر.";
  } else if (kind === "accept") {
    summary = "قُبل كتحذير.";
  } else {
    return { applied: false, summary: "نوع إصلاح غير معروف", remainingErrors: 0 };
  }

  // re-validate the (mutated) stored data
  const nodes = await repo.listNodes(bookId);
  const chunks = await repo.listChunks(bookId);
  const v = runValidation(nodes, chunks as unknown as RetrievalChunk[], false);
  const errors = v.findings.filter((f) => f.level === "error");
  const newStatus = errors.length ? "failed" : "needs_review";
  await repo.updateBookStatus(bookId, {
    findings: v.findings,
    status: book.status === "published" && !errors.length ? "published" : newStatus,
    errorSummary: errors.length ? errors[0].message : null,
  });
  await repo.appendAudit({
    bookId,
    reviewerId: REVIEWER(),
    action: `remediate.${kind}`,
    diff: payload,
  });
  summary += errors.length
    ? ` لا تزال ${errors.length} أخطاء بحاجة لمعالجة.`
    : " التحقق نظيف الآن — يمكن النشر.";
  return { applied: true, summary, remainingErrors: errors.length };
}

export async function listAllBooks(): Promise<BookDTO[]> {
  return getRepository().listBooks();
}

export async function deleteBook(bookId: string): Promise<void> {
  await getRepository().deleteBook(bookId);
}
