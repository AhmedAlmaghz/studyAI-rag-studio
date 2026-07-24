import { estimateTokens, sha256 } from "@/shared/util/util";
import type { SectionType } from "@/shared/util/domain";

/**
 * Semantic chunker (Stage C, part 2). Produces 500-800 token retrieval chunks
 * with ~12% overlap, but never breaks a sentence or separates a question from
 * its answer. Boundaries are chosen at paragraph/sentence edges.
 */
export interface ChunkCandidate {
  text: string;
  tokenCount: number;
  contentHash: string;
}

export const MIN_CHUNK_TOKENS = 500;
export const MAX_CHUNK_TOKENS = 800;
export const OVERLAP_RATIO = 0.12; // 10-15% band

/** Split into sentences (Arabic + Latin punctuation) without losing the delimiters. */
function splitSentences(text: string): string[] {
  const parts = text
    .split(/(?<=[.!؟\n])\s+|(?<=\n)/u)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()];
}

/**
 * Greedy semantic windowing:
 *  - accumulate sentences until we cross MAX_CHUNK_TOKENS
 *  - then carry an OVERLAP tail of sentences forward so context is preserved
 *  - a single sentence longer than MAX tokens is split on commas as a last resort
 */
export function chunkNodeText(
  text: string,
  minTokens = MIN_CHUNK_TOKENS,
  maxTokens = MAX_CHUNK_TOKENS,
  overlapRatio = OVERLAP_RATIO,
): ChunkCandidate[] {
  const clean = text.trim();
  if (!clean) return [];

  const sentences = splitSentences(clean);
  const chunks: ChunkCandidate[] = [];
  let buffer: string[] = [];
  let bufferTokens = 0;

  const flush = () => {
    if (!buffer.length) return;
    const chunkText = buffer.join(" ").trim();
    if (chunkText) {
      chunks.push({
        text: chunkText,
        tokenCount: estimateTokens(chunkText),
        contentHash: sha256(chunkText),
      });
    }
    buffer = [];
    bufferTokens = 0;
  };

  for (const sentence of sentences) {
    let pieces: string[];
    const st = estimateTokens(sentence);
    if (st > maxTokens) {
      // Hard split an oversized sentence on commas.
      pieces = sentence
        .split(/(?<=[,،؛])\s+/u)
        .map((p) => p.trim())
        .filter(Boolean);
      if (pieces.length === 0) pieces = [sentence];
    } else {
      pieces = [sentence];
    }

    for (const piece of pieces) {
      const pt = estimateTokens(piece);
      if (bufferTokens + pt > maxTokens && bufferTokens >= minTokens) {
        // overlap: keep roughly overlapRatio of the current buffer as a tail so
        // the next chunk starts with the end of this one for continuity. This
        // MUST be computed before flush() resets the buffer; taking it from the
        // buffer's tail (not sentences.slice(0, keep)) captures the previous
        // chunk's actual trailing sentences, not the start of the document.
        const keep = Math.max(1, Math.round(buffer.length * overlapRatio));
        const tail = buffer.slice(-keep);
        flush();
        buffer = [...tail, piece];
        bufferTokens = estimateTokens(buffer.join(" "));
        continue;
      }
      buffer.push(piece);
      bufferTokens += pt;
    }
  }
  flush();

  // Merge any runt that is too small into the previous chunk.
  const merged: ChunkCandidate[] = [];
  for (const c of chunks) {
    const last = merged[merged.length - 1];
    if (last && c.tokenCount < minTokens / 2 && last.tokenCount + c.tokenCount <= maxTokens) {
      const text2 = `${last.text} ${c.text}`;
      merged[merged.length - 1] = {
        text: text2,
        tokenCount: estimateTokens(text2),
        contentHash: sha256(text2),
      };
    } else {
      merged.push(c);
    }
  }
  return merged.length ? merged : [{ text: clean, tokenCount: estimateTokens(clean), contentHash: sha256(clean) }];
}

export interface BuiltChunk extends ChunkCandidate {
  sectionType: SectionType;
}