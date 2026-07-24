import { extractKeywords, normalizeForSearch } from "@/shared/ui/arabic-text";

/** Escape HTML special characters. Only `<mark>` is allowed as a tag downstream. */
export function escapeHtml(s: string): string {
    return s
        .replace(/&/g, "\x26amp;")
        .replace(/</g, "\x26lt;")
        .replace(/>/g, "\x26gt;")
        .replace(/"/g, "\x26quot;")
        .replace(/'/g, "\x26#39;");
}

/** Find the length of a match at the given index in the core text. */
export function findMatchLen(core: string, idx: number, query: string): number {
    const terms = extractKeywords(query).filter((t) => t.length > 1);
    if (!terms.length) return 0;
    const normCore = normalizeForSearch(core.slice(idx));
    for (const term of terms) {
        if (normCore.startsWith(term)) {
            // Approximate original length by counting non-space chars until end of term.
            // We can't perfectly map every char due to normalization collapsing, but
            // term.length gives a reasonable upper bound that's trimmed downstream.
            return Math.min(term.length, core.length - idx);
        }
    }
    // Fallback: take at least 1 char.
    return 1;
}

/** Client-side term highlighting (used when matchPositions are missing). */
export function clientSideHighlight(escapedText: string, query: string): string {
    const terms = Array.from(
        new Set(
            extractKeywords(query)
                .filter((t) => t.length > 1)
                .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
        ),
    );
    if (!terms.length) return escapedText;
    const re = new RegExp(`(${terms.join("|")})`, "gi");
    return escapedText.replace(
        re,
        '<mark class="rounded bg-yellow-200 px-0.5 text-slate-900">$1</mark>',
    );
}

/**
 * Highlight a snippet using server-provided `matchPositions` (offsets in the
 * ORIGINAL `text`, not the snippet). The snippet may have "..." prepended or
 * appended; offsets in the window are relative to the original text so we
 * shift them by the window-start index. Falls back to client-side term
 * matching if no positions are provided.
 */
export function highlightSnippet(
    text: string,
    snippet: string | undefined,
    matchPositions: number[] | undefined,
    query: string,
): string {
    const escapedSnippet = escapeHtml(snippet ?? text);

    // Try server-supplied positions first.
    if (Array.isArray(matchPositions) && matchPositions.length > 0 && snippet) {
        // Find the position of the snippet's core in the original text. The server
        // prepends/appends "..." but otherwise the core is a contiguous slice.
        const dot = "...";
        const hasPrefix = snippet.startsWith(dot);
        const hasSuffix = snippet.endsWith(dot);
        const core = hasPrefix && hasSuffix
            ? snippet.slice(dot.length, -dot.length)
            : hasPrefix
                ? snippet.slice(dot.length)
                : hasSuffix
                    ? snippet.slice(0, -dot.length)
                    : snippet;
        const coreStart = text.indexOf(core);
        if (coreStart >= 0) {
            // Map original-text offsets → snippet offsets (after escape).
            // We work in the unescaped snippet first, then escape the assembled
            // string at the end (mark tags are HTML, not user content).
            const positions = matchPositions
                .map((p) => p - coreStart)
                .filter((p) => p >= 0 && p < core.length)
                .sort((a, b) => a - b);

            // Merge overlapping ranges.
            const ranges: Array<[number, number]> = [];
            for (const p of positions) {
                const end = p + (core.length >= 1 ? Math.max(1, findMatchLen(core, p, query)) : 0);
                if (ranges.length && p <= ranges[ranges.length - 1][1]) {
                    ranges[ranges.length - 1][1] = Math.max(ranges[ranges.length - 1][1], end);
                } else {
                    ranges.push([p, end]);
                }
            }

            // Rebuild the snippet with <mark> wrappers.
            const out: string[] = [];
            let cursor = 0;
            for (const [s, e] of ranges) {
                if (s > cursor) out.push(escapeHtml(core.slice(cursor, s)));
                out.push(`<mark class="rounded bg-yellow-200 px-0.5 text-slate-900">${escapeHtml(core.slice(s, e))}</mark>`);
                cursor = e;
            }
            if (cursor < core.length) out.push(escapeHtml(core.slice(cursor)));
            const rebuilt = `${hasPrefix ? "..." : ""}${out.join("")}${hasSuffix ? "..." : ""}`;
            return rebuilt;
        }
    }

    // Client-side fallback: split by normalized query terms.
    return clientSideHighlight(escapedSnippet, query);
}

/** Highlight a plain field (title) without server positions. */
export function highlightPlain(text: string, query: string): string {
    return clientSideHighlight(escapeHtml(text), query);
}

/** True when a source name is "keyword"-like (FTS) or "semantic"-like (Vector). */
export function sourceTone(s: string): "blue" | "violet" {
    return s === "semantic" ? "violet" : "blue";
}

export function sourceLabel(s: string): string {
    return s === "semantic" ? "Vector" : "FTS";
}
