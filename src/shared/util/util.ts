import { createHash, randomUUID } from "node:crypto";

/** SHA-256 content hash (hex). The backbone of incremental re-embedding. */
export function sha256(text: string): string {
    return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Collision-resistant identifier for nodes and chunks. */
export function uuid(): string {
    return randomUUID();
}

export function nowIso(): string {
    return new Date().toISOString();
}

/**
 * Approximate token counter (no external tokenizer dependency).
 * Arabic text is denser per token than English, so we apply a mixed heuristic:
 * roughly 1 token per ~2.5 Arabic chars and ~4 Latin chars. This is an
 * estimate used only for chunk-size control and stats, never for billing.
 */
export function estimateTokens(text: string): number {
    if (!text) return 0;
    const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
    const latin = text.replace(/[\u0600-\u06FF]/g, "").length;
    return Math.ceil(arabic / 2.5 + latin / 4);
}

/**
 * Exponential backoff with full jitter. Honors Gemini API rate limits.
 * - base delay doubles each attempt
 * - random jitter avoids thundering-herd retries
 * - respects 429/503 style transient errors
 */
export interface RetryOptions {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    isRetryable?: (err: unknown) => boolean;
}

export function isTransientError(err: unknown): boolean {
    if (err && typeof err === "object") {
        // gRPC numeric status codes: 4 = DEADLINE_EXCEEDED, 14 = UNAVAILABLE
        const code = (err as { code?: unknown }).code;
        if (code === 4 || code === 14) return true;
    }
    const msg =
        typeof err === "object" && err && "message" in err
            ? String((err as { message?: unknown }).message)
            : String(err);
    return /rate.?limit|429|quota|temporarily|timeout|deadline|exceeded|503|500|ECONNRESET|ETIMEDOUT|fetch failed|unavailable/i.test(
        msg,
    );
}

export async function withRetry<T>(
    fn: () => Promise<T>,
    opts: RetryOptions = {},
): Promise<T> {
    const maxAttempts = opts.maxAttempts ?? 4;
    const baseDelayMs = opts.baseDelayMs ?? 700;
    const maxDelayMs = opts.maxDelayMs ?? 15_000;
    const isRetryable = opts.isRetryable ?? isTransientError;

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            if (attempt === maxAttempts || !isRetryable(err)) {
                throw err;
            }
            const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
            const jitter = Math.floor(Math.random() * exp); // full jitter
            await new Promise((r) => setTimeout(r, jitter));
        }
    }
    throw lastErr;
}

/** Bounded concurrency mapper — keeps embedding calls under rate limits. */
export async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    worker: (item: T, index: number) => Promise<R>,
    onProgress?: (done: number, total: number) => void,
): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let cursor = 0;
    let done = 0;
    async function run(): Promise<void> {
        while (cursor < items.length) {
            const i = cursor++;
            results[i] = await worker(items[i], i);
            done++;
            onProgress?.(done, items.length);
        }
    }
    const runners = Array.from({ length: Math.min(limit, items.length) }, run);
    await Promise.all(runners);
    return results;
}