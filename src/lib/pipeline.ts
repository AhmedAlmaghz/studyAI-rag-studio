import {
  parseMarkdown,
  flattenSections,
  extractPageNumber,
  type RawSection,
  type ParsedDocument,
} from "@/lib/markdown";
import { enrichSections, type EnrichmentInput, type EnrichmentOutput } from "@/lib/ai";
import { chunkNodeText } from "@/lib/chunking";
import {
  ContentNodeSchema,
  RetrievalChunkSchema,
  type ContentNode,
  type RetrievalChunk,
  type StageResult,
  type ValidationFinding,
} from "@/lib/schemas";
import {
  type NodeType,
  type SectionType,
  nodeTypeToSectionType,
} from "@/lib/domain";
import { uuid, nowIso, estimateTokens } from "@/lib/util";
import { EMBEDDING_SCHEMA_VERSION } from "@/config/embedding.config";

/* ----------------------------- public types ----------------------------- */
export interface BookMeta {
  countryId: string;
  gradeId: string;
  subjectId: string;
  title: string;
  version: number;
}
export interface SourceFile {
  fileName: string;
  content: string;
}
export interface PipelineHooks {
  onStage?: (stage: StageResult) => void;
  onEmbedProgress?: (done: number, total: number) => void;
  onEnrichProgress?: (done: number, total: number) => void;
}
export interface PipelineResult {
  nodes: ContentNode[];
  chunks: RetrievalChunk[];
  stageResults: StageResult[];
  findings: ValidationFinding[];
  embeddingTokens: number;
}

interface LogicalSection {
  fileName: string;
  title: string;
  body: string;
  depth: number;
  lineStart: number;
  lineEnd: number;
  ancestorTitles: string[];
  /** Raw markdown (title + body) preserved verbatim for the before/after view. */
  rawBefore: string;
}

/* ------------------------------ helpers ------------------------------ */
function pathToken(type: NodeType, order: number): string {
  const n = order + 1;
  switch (type) {
    case "unit": return `u${n}`;
    case "lesson": return `l${n}`;
    case "section": return `s${n}`;
    case "exercise": return `ex${n}`;
    case "activity": return `act${n}`;
    case "tip": return `tip${n}`;
    case "illustration": return `fig${n}`;
    case "definition": return `def${n}`;
    case "example": return `exa${n}`;
    default: return `n${n}`;
  }
}

function walkForAncestors(
  sections: RawSection[],
  ancestors: string[],
  depth: number,
  out: LogicalSection[],
  fileName: string,
): void {
  for (const s of sections) {
    const rawBefore = `# ${"#".repeat(Math.max(0, s.depth - 1))} ${s.title}\n\n${s.body}`.trim();
    out.push({
      fileName,
      title: s.title,
      body: s.body,
      depth: s.depth,
      lineStart: s.lineStart,
      lineEnd: s.lineEnd,
      ancestorTitles: [...ancestors],
      rawBefore,
    });
    walkForAncestors(s.children, [...ancestors, s.title], s.depth, out, fileName);
  }
}

/** Build a node tree from logical sections using a depth-based parent stack. */
function buildNodeTree(
  logical: LogicalSection[],
  enrichments: EnrichmentOutput[],
  meta: BookMeta,
): ContentNode[] {
  const now = nowIso();
  const nodes: ContentNode[] = [];
  const stack: { id: string; depth: number; type: NodeType; order: number }[] = [];
  const siblingCounter = new Map<string, number>();
  const base = `${meta.countryId}/${meta.gradeId}/${meta.subjectId}`;

  const pathOfAncestors = (ancestors: { token: string }[]): string =>
    [base, ...ancestors.map((a) => a.token)].join("/");

  logical.forEach((sec, i) => {
    while (stack.length && stack[stack.length - 1].depth >= sec.depth) stack.pop();

    const parent = stack[stack.length - 1];
    const parentId = parent?.id ?? null;
    const enrichment = enrichments[i];

    // sibling order under this parent
    const key = parentId ?? "__root__";
    const order = siblingCounter.get(key) ?? 0;
    siblingCounter.set(key, order + 1);

    const type: NodeType = enrichment?.type ?? "section";
    const id = uuid();

    // build path using ancestor tokens + this token
    const ancestorTokens = stack.map((s) => ({ token: pathToken(s.type, s.order) }));
    const path = `${pathOfAncestors(ancestorTokens)}/${pathToken(type, order)}`;

    const node: ContentNode = {
      id,
      type,
      title: sec.title,
      content: sec.body,
      rawBefore: sec.rawBefore,
      contextualSummary: enrichment?.contextualSummary?.slice(0, 400),
      pageNumber: enrichment?.pageNumber ?? extractPageNumber(`${sec.title}\n${sec.body}`),
      order,
      parentId,
      path,
      tags: enrichment?.keywords ?? [],
      sourceLineStart: sec.lineStart,
      sourceLineEnd: sec.lineEnd,
      isSplit: false,
      splitIndex: 0,
      needsReEmbedding: false,
      embeddingVersion: EMBEDDING_SCHEMA_VERSION,
      createdAt: now,
      updatedAt: now,
      version: meta.version,
    };
    nodes.push(node);
    stack.push({ id, depth: sec.depth, type, order });
  });
  return nodes;
}

/** Firestore hard limit is 1 MiB per document. A node stores content + rawBefore
 *  (~2x content) + metadata, so we split any node whose content crosses
 *  SPLIT_BYTES into consecutive linked parts (isSplit=true, splitIndex=0..n). */
export const SPLIT_BYTES = 350_000;

/** Binary-search the longest prefix whose UTF-8 byte length fits maxBytes. */
function byteSlice(text: string, maxBytes: number): [string, string] {
  const enc = new TextEncoder();
  if (enc.encode(text).length <= maxBytes) return [text, ""];
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (enc.encode(text.slice(0, mid)).length <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  return [text.slice(0, lo), text.slice(lo)];
}

function splitTextIntoParts(text: string, maxBytes: number): string[] {
  const enc = new TextEncoder();
  if (enc.encode(text).length <= maxBytes) return [text];
  const paragraphs = text.split(/\n{2,}/);
  const parts: string[] = [];
  let buf = "";
  const flushBuf = () => {
    if (buf) {
      parts.push(buf);
      buf = "";
    }
  };
  for (const p of paragraphs) {
    if (enc.encode(p).length > maxBytes) {
      // oversized single paragraph -> byte-accurate slicing (Arabic is multibyte)
      flushBuf();
      let rest = p;
      while (enc.encode(rest).length > maxBytes) {
        const [fit, remainder] = byteSlice(rest, maxBytes);
        parts.push(fit);
        rest = remainder;
      }
      if (rest) buf = rest;
    } else {
      const candidate = buf ? `${buf}\n\n${p}` : p;
      if (enc.encode(candidate).length > maxBytes) {
        flushBuf();
        buf = p;
      } else {
        buf = candidate;
      }
    }
  }
  flushBuf();
  return parts.length ? parts : [text];
}

/** Split oversized nodes into consecutive linked parts, preserving sibling order. */
function splitOversizedNodes(nodes: ContentNode[]): ContentNode[] {
  const byParent = new Map<string | null, ContentNode[]>();
  for (const n of nodes) {
    const k = n.parentId;
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k)!.push(n);
  }
  const result: ContentNode[] = [];
  for (const group of byParent.values()) {
    group.sort((a, b) => a.order - b.order);
    let order = 0;
    for (const node of group) {
      const parts = splitTextIntoParts(node.content, SPLIT_BYTES);
      parts.forEach((part, i) => {
        const isFirst = i === 0;
        result.push({
          ...node,
          id: isFirst ? node.id : uuid(),
          content: part,
          title: parts.length > 1 ? `${node.title} (جزء ${i + 1}/${parts.length})` : node.title,
          isSplit: parts.length > 1,
          splitIndex: i,
          order: order++,
          path: parts.length > 1 ? `${node.path}/p${i + 1}` : node.path,
        });
      });
    }
  }
  return result;
}

function nearestAncestor(
  nodes: ContentNode[],
  byId: Map<string, ContentNode>,
  startId: string,
  predicate: (n: ContentNode) => boolean,
): ContentNode | null {
  let cur = byId.get(startId) ?? null;
  while (cur) {
    if (predicate(cur)) return cur;
    cur = cur.parentId ? (byId.get(cur.parentId) ?? null) : null;
  }
  return null;
}

/* --------------------- strict validation gate (Stage E) --------------------- */
export interface ValidationResult {
  findings: ValidationFinding[];
  status: StageResult["status"];
  warnings: string[];
  errors: string[];
}

export function runValidation(
  nodes: ContentNode[],
  chunks: RetrievalChunk[],
  checkEmbedding: boolean,
): ValidationResult {
  const findings: ValidationFinding[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // 1) Zod per node
  for (const node of nodes) {
    const r = ContentNodeSchema.safeParse(node);
    if (!r.success) {
      findings.push({
        level: "error",
        code: "NODE_SCHEMA",
        message: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        nodeId: node.id,
      });
    }
  }
  // 2) Zod per chunk (+ dimension check when embeddings are populated)
  const hashSeen = new Map<string, string>();
  for (const chunk of chunks) {
    if (checkEmbedding && chunk.embedding.length !== 1536) {
      findings.push({
        level: "error",
        code: "EMBEDDING_DIM",
        message: `متجه بحجم ${chunk.embedding.length} بدلاً من 1536`,
        chunkId: chunk.chunkId,
      });
    }
    const r = checkEmbedding ? RetrievalChunkSchema.safeParse(chunk) : null;
    if (r && !r.success) {
      findings.push({
        level: "error",
        code: "CHUNK_SCHEMA",
        message: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        chunkId: chunk.chunkId,
      });
    }
    const prev = hashSeen.get(chunk.contentHash);
    if (prev && prev !== chunk.chunkId) {
      findings.push({
        level: "error",
        code: "DUPLICATE_HASH",
        message: `محتوى مكرر (نفس contentHash)`,
        chunkId: chunk.chunkId,
      });
    } else {
      hashSeen.set(chunk.contentHash, chunk.chunkId);
    }
  }
  // 3) orphan nodes
  for (const node of nodes) {
    if (node.parentId && !byId.has(node.parentId)) {
      findings.push({
        level: "error",
        code: "ORPHAN_NODE",
        message: "عقدة يتيمة بدون أصل صحيح",
        nodeId: node.id,
      });
    }
  }
  // 4) ascending page numbers within book (warning)
  let lastPage = -1;
  for (const node of nodes) {
    if (node.pageNumber != null) {
      if (node.pageNumber < lastPage) {
        findings.push({
          level: "warning",
          code: "PAGE_ORDER",
          message: `تراجع ترقيم الصفحات: ${node.pageNumber} بعد ${lastPage}`,
          nodeId: node.id,
        });
      }
      lastPage = Math.max(lastPage, node.pageNumber);
    }
  }

  const errors = findings.filter((f) => f.level === "error");
  return {
    findings,
    status: errors.length ? "failed" : findings.length ? "warning" : "ok",
    warnings: findings.filter((f) => f.level === "warning").map((f) => f.message),
    errors: errors.map((f) => f.message),
  };
}

/* ------------------------------- runner ------------------------------- */
export interface PipelineOptions {
  hooks?: PipelineHooks;
  /** When false, Stage D is skipped and chunks get empty embeddings (used by the
   *  incremental re-embedding path, which reuses old vectors for unchanged chunks). */
  embed?: boolean;
}

export async function runPipeline(
  meta: BookMeta,
  files: SourceFile[],
  opts: PipelineOptions = {},
): Promise<PipelineResult> {
  const hooks = opts.hooks ?? {};
  const doEmbed = opts.embed ?? true;
  const stageResults: StageResult[] = [];
  const findings: ValidationFinding[] = [];
  const t = (ms: number) => ms;

  const timed = async <R>(
    stage: StageResult["stage"],
    fn: () => Promise<R> | R,
  ): Promise<R> => {
    const start = Date.now();
    // Push the record FIRST so the inner function can mutate it (e.g. set
    // itemsProcessed or, for the validate stage, the final status).
    const sr: StageResult = {
      stage,
      status: "running",
      itemsProcessed: 0,
      durationMs: 0,
      warnings: [],
      errors: [],
    };
    stageResults.push(sr);
    try {
      const r = await fn();
      sr.durationMs = t(Date.now() - start);
      // Preserve a status the inner function set (validate sets failed/warning);
      // otherwise default to ok.
      if (sr.status === "running") sr.status = "ok";
      hooks.onStage?.(sr);
      return r;
    } catch (err) {
      sr.durationMs = t(Date.now() - start);
      sr.status = "failed";
      sr.errors = [err instanceof Error ? err.message : String(err)];
      hooks.onStage?.(sr);
      throw err;
    }
  };

  /* ---- Stage A: Structural parsing (zero API cost) ---- */
  const docs: ParsedDocument[] = [];
  const logical: LogicalSection[] = [];
  await timed("parse", () => {
    for (const f of files) {
      const doc = parseMarkdown(f.content);
      docs.push(doc);
      const sections = flattenSections(doc.sections).length ? doc.sections : [];
      const fileLogical: LogicalSection[] = [];
      walkForAncestors(sections, [], 0, fileLogical, f.fileName);
      // top-level sections of a file sit at depth 1 under the book
      logical.push(...fileLogical);
    }
    if (logical.length === 0) {
      // No headings at all: treat the whole content as one section.
      for (const f of files) {
        logical.push({
          fileName: f.fileName,
          title: meta.title,
          body: f.content.trim(),
          depth: 1,
          lineStart: 1,
          lineEnd: f.content.split(/\r?\n/).length,
          ancestorTitles: [],
          rawBefore: f.content.trim(),
        });
      }
    }
    stageResults[stageResults.length - 1].itemsProcessed = logical.length;
    return undefined;
  });

  /* ---- Stage B: Semantic enrichment (LLM) ---- */
  const enrichInputs: EnrichmentInput[] = logical.map((s) => ({
    title: s.title,
    body: s.body,
    ancestorTitles: s.ancestorTitles,
    fallbackPage: docs.flatMap((d) => [d.frontmatter.page]).find((p): p is number => typeof p === "number") ?? null,
  }));
  const enrichments: EnrichmentOutput[] = await timed("enrich", async () => {
    const out = await enrichSections(enrichInputs, hooks.onEnrichProgress);
    stageResults[stageResults.length - 1].itemsProcessed = out.length;
    return out;
  });

  /* ---- Stage C: build the two parallel representations ---- */
  let nodes: ContentNode[] = [];
  let chunkSpecs: { node: ContentNode; text: string; tokenCount: number; contentHash: string }[] = [];
  await timed("build", () => {
    nodes = buildNodeTree(logical, enrichments, meta);
    // Enforce the Firestore 1 MiB document limit: split oversized nodes into
    // consecutive linked parts (isSplit=true) BEFORE chunking.
    const splitCount = nodes.filter(
      (n) => new TextEncoder().encode(n.content).length > SPLIT_BYTES,
    ).length;
    nodes = splitOversizedNodes(nodes);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const node of nodes) {
      const textBase = `${node.title}\n\n${node.content}`.trim();
      const candidates = chunkNodeText(textBase);
      for (const c of candidates) {
        chunkSpecs.push({ node, text: c.text, tokenCount: c.tokenCount, contentHash: c.contentHash });
      }
    }
    stageResults[stageResults.length - 1].itemsProcessed = nodes.length;
    // expose chunk count via message (+ note any splits applied)
    stageResults[stageResults.length - 1].message =
      `${chunkSpecs.length} مقطع استرجاع` + (splitCount ? ` · ${splitCount} عقدة مُقسّمة (حد 1MB)` : "");
    return undefined;
  });

  /* ---- Stage D: embeddings (gemini-embedding-2, dim=1536) ---- */
  let chunks: RetrievalChunk[] = [];
  await timed("embed", async () => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const texts = chunkSpecs.map((c) => c.text);
    const now = nowIso();

    // When embed=false, leave embeddings empty — the incremental re-embedding
    // path will copy old vectors for unchanged chunks and embed only changed ones.
    let vectors: number[][];
    if (doEmbed) {
      const batch = await (await import("@/lib/ai")).embedDocuments(texts, hooks.onEmbedProgress);
      vectors = batch.vectors;
      // surface network/API fallbacks as a warning on the embed stage
      if (batch.fallbackCount > 0) {
        const sr = stageResults[stageResults.length - 1];
        sr.status = sr.status === "ok" ? "warning" : sr.status;
        sr.warnings.push(
          `${batch.fallbackCount} مقطع استخدم متجهًا احتياطيًا (فشل الاتصال بـ Gemini). ` +
            `أعد التضمين لاحقًا. السبب: ${batch.firstError ?? "غير معروف"}`,
        );
      }
    } else {
      vectors = texts.map(() => [] as number[]);
    }

    chunks = chunkSpecs.map((spec, i) => {
      const node = spec.node;
      const unit = nearestAncestor(nodes, byId, node.id, (n) => n.type === "unit") ?? node;
      const lesson = nearestAncestor(nodes, byId, node.id, (n) => n.type === "lesson") ?? node;
      const sectionType: SectionType = nodeTypeToSectionType(node.type);
      const chunk: RetrievalChunk = {
        chunkId: uuid(),
        text: spec.text,
        contextualSummary: node.tags.length
          ? `${node.title} — ${node.tags.slice(0, 3).join("، ")}`
          : node.title,
        embedding: vectors[i],
        embeddingVersion: EMBEDDING_SCHEMA_VERSION,
        taskTypeUsed: "RETRIEVAL_DOCUMENT",
        countryId: meta.countryId,
        gradeId: meta.gradeId,
        bookId: "",
        subjectId: meta.subjectId,
        unitId: unit.id,
        lessonId: lesson.id,
        sectionType,
        pageNumber: node.pageNumber,
        sourceNodeId: node.id,
        keywords: node.tags,
        tokenCount: spec.tokenCount,
        contentHash: spec.contentHash,
        fullText: spec.text,
        createdAt: now,
        version: meta.version,
      };
      return chunk;
    });
    stageResults[stageResults.length - 1].itemsProcessed = chunks.length;
    return undefined;
  });

  /* ---- Stage E: strict validation gate ---- */
  await timed("validate", () => {
    const v = runValidation(nodes, chunks, doEmbed);
    findings.push(...v.findings);
    const sr = stageResults[stageResults.length - 1];
    sr.itemsProcessed = v.findings.length;
    sr.status = v.status;
    sr.warnings = v.warnings;
    sr.errors = v.errors;
    return undefined;
  });

  const embeddingTokens = chunks.reduce((sum, c) => sum + c.tokenCount, 0);
  return { nodes, chunks, stageResults, findings, embeddingTokens };
}

export { estimateTokens };
