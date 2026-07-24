import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import {
  EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_TASK_INGESTION,
  EMBEDDING_TASK_QUERY,
  assertEmbeddingDimension,
} from "@/core/config/embedding.config";
import type { NodeType } from "@/shared/util/domain";
import { sha256, withRetry, mapWithConcurrency } from "@/shared/util/util";
import { extractPageNumber } from "@/shared/util/markdown";
import {
  getGeminiApiKey,
  getLlmModel,
  aiClientVersion,
} from "@/shared/ai/ai-config";

/**
 * AI layer (server-only). Talks to Gemini ONLY through the server boundary
 * (never the browser). Two responsibilities:
 *   1) LLM semantic enrichment (Stage B) — classify node type, page, summary, keywords.
 *   2) Embeddings (Stage D) — gemini-embedding-2, dim=1536, task=RETRIEVAL_DOCUMENT.
 *
 * The Gemini API key is read from the Settings UI (runtime) or env. When absent we
 * fall back to a DETERMINISTIC mock so the pipeline is fully exercisable in any
 * environment. The mock embedding is a stable hash of the text, which keeps the
 * incremental re-embedding demo honest (same text => same vector).
 */

export function LLM_MODEL(): string {
  return getLlmModel();
}

let _client: GoogleGenAI | null = null;
let _clientVersion = -1;
function client(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) return null;
  // Rebuild if the key changed (settings update bumps the version).
  const v = aiClientVersion();
  if (!_client || _clientVersion !== v) {
    _client = new GoogleGenAI({
      apiKey: key,
      // Generous request timeout — the preview sandbox can be slow reaching Google.
      httpOptions: { timeout: 180_000 },
    });
    _clientVersion = v;
  }
  return _client;
}

export function aiMode(): "live" | "mock" {
  return client() ? "live" : "mock";
}

export interface EnrichmentInput {
  title: string;
  body: string;
  ancestorTitles: string[];
  fallbackPage: number | null;
}
export interface EnrichmentOutput {
  type: NodeType;
  pageNumber: number | null;
  contextualSummary: string;
  keywords: string[];
}

const VALID_NODE_TYPES: NodeType[] = [
  "unit",
  "lesson",
  "section",
  "exercise",
  "activity",
  "tip",
  "illustration",
  "definition",
  "example",
];

/* ----------------------------------------------------------------------- *
 *  LLM ENRICHMENT (Stage B)
 * ----------------------------------------------------------------------- */
function classifyByHeuristics(title: string, body: string): NodeType {
  const t = `${title}\n${body}`.toLowerCase();
  if (/(تمرين|تدريب|سؤال|أجب|اختر|أوجد\s+الناتج|حلّ?)/.test(t)) return "exercise";
  if (/(نشاط|اعمل|صمم|ارسم\s+مخطط)/.test(t)) return "activity";
  if (/(نصيحة|ملاحظة|تنبيه|تذكر|انتبه|إرشاد)/.test(t)) return "tip";
  if (/(تعريف|المفهوم|نُعرّف|يُعرّف)/.test(t)) return "definition";
  if (/(مثال|مثال\s+تطبيقي|للتوضيح)/.test(t)) return "example";
  if (/(شكل|رسم|صورة|مخطط|جدول|رسم\s+بياني)/.test(t)) return "illustration";
  if (/(الدرس|درس)/.test(title)) return "lesson";
  if (/(الوحدة|وحدة)/.test(title)) return "unit";
  if (/(محور|العنوان|فكرة\s+عامة)/.test(title)) return "section";
  return "section";
}

function heuristicKeywords(title: string, body: string): string[] {
  const stop = new Set([
    "في","من","إلى","على","عن","التي","الذي","هذا","هذه","ذلك","مع","أن","إن","كان",
    "هو","هي","ما","لا","أو","ثم","كل","بعض","عند","بين","the","a","an","of","to","is","are",
  ]);
  const freq = new Map<string, number>();
  const words = `${title} ${body}`
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w.toLowerCase()));
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);
}

function mockEnrich(input: EnrichmentInput): EnrichmentOutput {
  const type = classifyByHeuristics(input.title, input.body);
  const pageNumber =
    input.fallbackPage ?? extractPageNumber(`${input.title}\n${input.body}`);
  const firstSentence = input.body.split(/[.!؟\n]/)[0]?.trim().slice(0, 160) || input.title;
  const ctx = input.ancestorTitles.length
    ? `${input.ancestorTitles.join(" ← ")}`
    : input.title;
  return {
    type,
    pageNumber,
    contextualSummary: `${ctx}: ${firstSentence}`,
    keywords: heuristicKeywords(input.title, input.body),
  };
}

function parseLiveJson(raw: string, fallback: EnrichmentInput): EnrichmentOutput {
  try {
    const obj = JSON.parse(raw) as Partial<EnrichmentOutput> & { node_type?: string; type?: string };
    const typeCandidate = (obj.type ?? obj.node_type ?? "") as NodeType;
    const type: NodeType = VALID_NODE_TYPES.includes(typeCandidate)
      ? typeCandidate
      : classifyByHeuristics(fallback.title, fallback.body);
    const pageNumber =
      typeof obj.pageNumber === "number"
        ? obj.pageNumber
        : typeof (obj as { page_number?: number }).page_number === "number"
          ? (obj as { page_number: number }).page_number
          : fallback.fallbackPage;
    const keywords = Array.isArray(obj.keywords)
      ? obj.keywords.filter((k): k is string => typeof k === "string").slice(0, 8)
      : heuristicKeywords(fallback.title, fallback.body);
    const summary =
      typeof obj.contextualSummary === "string" && obj.contextualSummary.trim()
        ? obj.contextualSummary.trim().slice(0, 400)
        : mockEnrich(fallback).contextualSummary;
    return { type, pageNumber, keywords, contextualSummary: summary };
  } catch {
    return mockEnrich(fallback);
  }
}

export async function enrichSection(input: EnrichmentInput): Promise<EnrichmentOutput> {
  const ai = client();
  if (!ai) return mockEnrich(input);

  const prompt = `أنت مساعد يحلّل محتوى مناهج عربية. حلل القسم التالي وأعد JSON فقط.
أعد كائن JSON بالحقول:
- "type": واحد من [${VALID_NODE_TYPES.join(", ")}]
- "pageNumber": رقم الصفحة إن وُجد في النص أو null
- "contextualSummary": ملخص سياقي قصير (أقل من 400 حرف) يوضّح مكان هذا المقطع داخل الدرس
- "keywords": مصفوفة من 3 إلى 8 كلمات مفتاحية

العنوان: ${input.title}
المسار: ${input.ancestorTitles.join(" / ")}
المحتوى:
${input.body.slice(0, 4000)}`;

  try {
    const res: GenerateContentResponse = await withRetry(
      () =>
        ai.models.generateContent({
          model: LLM_MODEL(),
          contents: prompt,
          config: { responseMimeType: "application/json", temperature: 0.1 },
        }),
      { maxAttempts: 3 },
    );
    return parseLiveJson(res.text ?? "", input);
  } catch (e) {
    console.error("[enrichSection] LLM call failed, falling back to heuristics:", describeSdkError(e));
    return mockEnrich(input);
  }
}

export async function enrichSections(
  inputs: EnrichmentInput[],
  onProgress?: (done: number, total: number) => void,
): Promise<EnrichmentOutput[]> {
  return mapWithConcurrency(inputs, client() ? 3 : 12, enrichSection, onProgress);
}

/* ----------------------------------------------------------------------- *
 *  EMBEDDINGS (Stage D) — gemini-embedding-2, dim=1536
 * ----------------------------------------------------------------------- */
function mockEmbed(text: string): number[] {
  // Deterministic LCG seeded by sha256(text). Stable per content => reusable
  // across versions so incremental re-embedding truly skips unchanged chunks.
  const hex = sha256(text);
  let seed = 0;
  for (let i = 0; i < hex.length; i++) seed = (seed * 31 + hex.charCodeAt(i)) >>> 0;
  const vec = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    vec[i] = (seed / 0x7fffffff) * 2 - 1; // [-1, 1]
  }
  // L2 normalize (matches live gemini-embedding-2 behaviour for non-default dims).
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => v / norm);
}

/** Extract a readable message from a @google/genai SDK error. */
function describeSdkError(e: unknown): string {
  if (!e || typeof e !== "object") return String(e);
  const err = e as {
    message?: string;
    status?: number | string;
    error?: { message?: string; status?: string; code?: number };
    cause?: { message?: string };
  };
  const msg = err.message || err.error?.message || err.cause?.message || "unknown";
  const status = err.status || err.error?.code || err.error?.status;
  return status ? `[${status}] ${msg}` : msg;
}

/** Embed a single text with a given task type. */
export async function embedOne(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = EMBEDDING_TASK_INGESTION,
): Promise<number[]> {
  const ai = client();
  if (!ai) {
    const v = mockEmbed(text);
    assertEmbeddingDimension(v);
    return v;
  }
  try {
    const res = await withRetry(
      () =>
        ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: text,
          config: { taskType, outputDimensionality: EMBEDDING_DIMENSIONS },
        }),
      { maxAttempts: 4 },
    );
    const values = res.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new Error("Gemini returned an empty embedding vector");
    }
    assertEmbeddingDimension(values);
    return values;
  } catch (e) {
    throw new Error(
      `فشل توليد المتجه عبر ${EMBEDDING_MODEL}: ${describeSdkError(e)}. ` +
        `تأكد من صحة مفتاح Gemini وأن النموذج مفعّل لمفتاحك (راجع صفحة الإعدادات ← اختبار التضمين).`,
    );
  }
}

/**
 * Embed many retrieval documents with bounded concurrency + backoff.
 * NOTE: gemini-embedding-2 aggregates multiple inputs into one vector, so we
 * MUST embed each chunk separately and parallelize on our side (per the docs).
 */
export interface EmbedBatchResult {
  vectors: number[][];
  /** number of chunks that fell back to a mock vector (network/API failure). */
  fallbackCount: number;
  /** first error message, if any. */
  firstError: string | null;
}

/**
 * Embed many retrieval documents with bounded concurrency + backoff.
 * Resilient: if the LIVE embedding call fails after retries (e.g. network
 * deadline/timeout), we fall back to a deterministic mock vector for that chunk
 * so book processing never hard-aborts — the book is still saved with a clear
 * warning, and the affected chunks can be re-embedded later via the on-demand
 * job once connectivity is restored.
 */
export async function embedDocuments(
  texts: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<EmbedBatchResult> {
  const live = !!client();
  let fallbackCount = 0;
  let firstError: string | null = null;
  const vectors = await mapWithConcurrency(
    texts,
    5,
    async (t) => {
      try {
        return await embedOne(t, EMBEDDING_TASK_INGESTION);
      } catch (e) {
        if (!firstError) firstError = e instanceof Error ? e.message : String(e);
        if (live) {
          // network/API failure in live mode → deterministic fallback (not silent)
          fallbackCount++;
          const v = mockEmbed(t);
          assertEmbeddingDimension(v);
          return v;
        }
        throw e;
      }
    },
    onProgress,
  );
  return { vectors, fallbackCount, firstError };
}

/** Query-side embedding — used by the QA test harness / consumer parity checks. */
export async function embedQuery(text: string): Promise<number[]> {
  return embedOne(text, EMBEDDING_TASK_QUERY);
}

export const AI_INFO = {
  llmModel: LLM_MODEL(),
  embeddingModel: EMBEDDING_MODEL,
  dimensions: EMBEDDING_DIMENSIONS,
  taskIngestion: EMBEDDING_TASK_INGESTION,
  taskQuery: EMBEDDING_TASK_QUERY,
};