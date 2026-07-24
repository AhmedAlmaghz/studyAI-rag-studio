import type { HistoryEntry } from "./types";

export const HISTORY_KEY = "curriculum.searchHistory.v1";
export const HISTORY_MAX = 50;

/**
 * Sanitize a query string before persisting it to localStorage. Strips any HTML
 * tags and escapes angle brackets so stored history cannot carry markup that
 * would be rendered unsafely when read back.
 */
function sanitizeQuery(q: string): string {
  return q.replace(/<[^>]*>/g, "").replace(/</g, "<").replace(/>/g, ">");
}

/** Read the search history from localStorage. */
export function readHistory(): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: HistoryEntry[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as { q?: unknown }).q === "string" &&
        typeof (item as { ts?: unknown }).ts === "number"
      ) {
        out.push({
          q: sanitizeQuery((item as { q: string }).q),
          ts: (item as { ts: number }).ts,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Write the search history to localStorage. */
export function writeHistory(items: HistoryEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = items
      .map((it) => ({ q: sanitizeQuery(it.q), ts: it.ts }))
      .slice(0, HISTORY_MAX);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(sanitized));
  } catch {
    /* ignore quota / privacy errors */
  }
}
