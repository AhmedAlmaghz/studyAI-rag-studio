/**
 * Arabic text normalization utilities (Phase 1 — search foundation).
 *
 * Arabic search suffers because the same word can be written many ways:
 * diacritics (tashkeel), different alef forms (أ إ آ ا), ya/alif maqsura
 * (ي/ى), ta marbuta (ة/ه), waw/ya with hamza (ؤ ئ), and tatweel (ـ) all
 * fragment the term space. These functions collapse those variants so that
 * indexing and querying share one canonical form.
 *
 * The module is pure string processing — no external dependencies, no side
 * effects — so it can be used safely on both the server and the client.
 */

/**
 * Characters considered part of a word: Arabic letters, Arabic-Indic digits,
 * extended Arabic letters, Latin letters (incl. Latin-1 supplement), and
 * ASCII digits. Everything else (whitespace, punctuation, symbols) is a token
 * boundary.
 */
const WORD_CHAR_RE = /[\u0621-\u064A\u0660-\u0669\u066E-\u06FFa-zA-Z\u00C0-\u024F0-9]/;

/** Regex that splits on runs of non-word characters (whitespace + punctuation). */
const NON_WORD_SPLIT_RE = /[^\u0621-\u064A\u0660-\u0669\u066E-\u06FFa-zA-Z\u00C0-\u024F0-9]+/;

/**
 * Arabic diacritics (tashkeel) + Quranic annotation signs to strip:
 * harakat (fatha/damma/kasra), tanwin, shadda, sukun, dagger/superscript alef,
 * hamza marks, and Quranic annotation signs.
 */
const DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g;

/** Zero-width characters: ZWSP, ZWNJ, ZWJ, BOM/ZWNBSP. */
const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

/** Tatweel / kashida (U+0640): a decorative letter elongation. */
const TATWEEL_RE = /\u0640/g;

/**
 * Remove Arabic diacritics (tashkeel): harakat, tanwin, shadda, sukun, dagger
 * alef, and Quranic annotation signs. Leaves the base letters intact.
 *
 * @example stripDiacritics("الْعَرَبِيَّةُ") === "العربية"
 */
export function stripDiacritics(text: string): string {
    if (!text) return "";
    return text.replace(DIACRITICS_RE, "");
}

/**
 * Normalize Arabic letter variants to their canonical base forms:
 *  - أ إ آ ٱ → ا (alef variants to bare alef)
 *  - ى → ي (alef maqsura to ya)
 *  - ة → ه (ta marbuta to ha)
 *  - ؤ → و (waw with hamza to waw)
 *  - ئ → ي (ya with hamza to ya)
 *  - remove tatweel ـ (kashida, U+0640)
 *  - remove zero-width characters (U+200B, U+200C, U+200D, U+FEFF)
 *
 * Diacritics are NOT removed here — call {@link stripDiacritics} for that.
 *
 * @example normalizeArabic("القرآن") === "القران"
 * @example normalizeArabic("مدرسة") === "مدرسه"
 */
export function normalizeArabic(text: string): string {
    if (!text) return "";
    return text
        .replace(TATWEEL_RE, "")
        .replace(ZERO_WIDTH_RE, "")
        .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627") // alef variants → bare alef
        .replace(/\u0649/g, "\u064A") // alef maqsura → ya
        .replace(/\u0629/g, "\u0647") // ta marbuta → ha
        .replace(/\u0624/g, "\u0648") // waw with hamza → waw
        .replace(/\u0626/g, "\u064A"); // ya with hamza → ya
}

/**
 * Combined canonicalization used for both indexing and querying:
 * strip diacritics → normalize Arabic letters → trim → collapse whitespace →
 * lowercase. Applying the exact same transform at index and query time is what
 * makes variant spellings match.
 *
 * @example normalizeForSearch("الْعَرَبِيَّةُ") === "العربيه"
 * @example normalizeForSearch("القرآن") === "القران"
 */
export function normalizeForSearch(text: string): string {
    if (!text) return "";
    return stripDiacritics(normalizeArabic(text))
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
}

/**
 * Tokenize text into an array of terms: normalize for search, then split on
 * whitespace and punctuation (Arabic + Latin). Empty strings and pure-
 * punctuation fragments are filtered out.
 *
 * @example tokenize("مرحبا بالعالم!") // ["مرحبا", "بالعالم"]
 */
export function tokenize(text: string): string[] {
    const normalized = normalizeForSearch(text);
    if (!normalized) return [];
    return normalized
        .split(NON_WORD_SPLIT_RE)
        .filter((t) => t.length > 0 && WORD_CHAR_RE.test(t));
}

/**
 * Common Arabic stopwords (prepositions, pronouns, articles, conjunctions).
 * Stored in their NORMALIZED form so they compare directly against tokens
 * produced by {@link tokenize} / {@link normalizeForSearch}.
 */
const RAW_STOPWORDS = [
    "في",
    "من",
    "إلى",
    "على",
    "عن",
    "أن",
    "إن",
    "مع",
    "هذا",
    "هذه",
    "ذلك",
    "التي",
    "الذي",
    "الذين",
    "ما",
    "لا",
    "لم",
    "لن",
    "قد",
    "كان",
    "كانت",
    "يكون",
    "أو",
    "ثم",
    "حتى",
    "إذا",
    "إذ",
    "حيث",
    "كل",
    "بعض",
    "غير",
    "بين",
    "دون",
    "قبل",
    "بعد",
    "عند",
    "فوق",
    "تحت",
    "حول",
    "نحو",
    "خلال",
    "بل",
    "هما",
    "هم",
    "هن",
    "نحن",
    "أنت",
    "أنتم",
];

/** Readonly set of normalized Arabic stopwords. */
export const STOPWORDS: ReadonlySet<string> = new Set(
    RAW_STOPWORDS.map((w) => normalizeForSearch(w)),
);

/**
 * Extract the most meaningful terms from text: tokenize, then keep only terms
 * longer than 2 characters that are not common Arabic stopwords. Duplicates
 * are removed while preserving first-seen order. Used for query expansion /
 * keyword extraction.
 *
 * @example extractKeywords("الرياضيات هي علم الأرقام") // ["الرياضيات", "علم", "الأرقام"]
 */
export function extractKeywords(text: string): string[] {
    const tokens = tokenize(text);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of tokens) {
        if (t.length <= 2) continue;
        if (STOPWORDS.has(t)) continue;
        if (seen.has(t)) continue;
        seen.add(t);
        out.push(t);
    }
    return out;
}

/**
 * Internal: normalize for matching while preserving a mapping from each
 * normalized character back to its index in the original text. Uses the same
 * letter/diacritic normalization as {@link normalizeForSearch} but skips
 * whitespace collapse/trim so positions stay 1:1 (or 1:0 for removed chars),
 * which lets us translate match offsets back to the original string.
 */
function normalizeForMatchWithMapping(text: string): {
    normalized: string;
    origIndex: number[];
} {
    const normalized: string[] = [];
    const origIndex: number[] = [];
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        // Skip diacritics (tashkeel) — removed, no output char.
        if (DIACRITICS_RE.test(ch)) continue;
        // Skip tatweel and zero-width characters — removed.
        if (ch === "\u0640" || ZERO_WIDTH_RE.test(ch)) continue;
        // Apply the same letter substitutions as normalizeArabic.
        let out: string;
        switch (ch) {
            case "\u0622":
            case "\u0623":
            case "\u0625":
            case "\u0671":
                out = "\u0627";
                break;
            case "\u0649":
            case "\u0626":
                out = "\u064A";
                break;
            case "\u0629":
                out = "\u0647";
                break;
            case "\u0624":
                out = "\u0648";
                break;
            default:
                out = ch;
        }
        // Lowercase (1:1 for Arabic + basic Latin; push one origIndex per output
        // char so the mapping stays in sync even for rare multi-char lowercasing).
        const lower = out.toLowerCase();
        for (let j = 0; j < lower.length; j++) {
            normalized.push(lower[j]);
            origIndex.push(i);
        }
    }
    return { normalized: normalized.join(""), origIndex };
}

/** Whether a single character is a word character (letter or digit). */
function isWordChar(ch: string | undefined): boolean {
    return !!ch && WORD_CHAR_RE.test(ch);
}

/** A match range in normalized-text coordinates. */
interface NormMatch {
    start: number;
    end: number;
}

/**
 * Find occurrences of any term in the normalized text. When `wordBoundary` is
 * true, only whole-word matches (bounded by non-word chars / string edges) are
 * returned; otherwise every substring occurrence is returned. Results are
 * sorted by start position.
 */
function findTermMatches(
    normText: string,
    terms: string[],
    wordBoundary: boolean,
): NormMatch[] {
    const matches: NormMatch[] = [];
    for (const term of terms) {
        if (!term) continue;
        let from = 0;
        while (from <= normText.length) {
            const idx = normText.indexOf(term, from);
            if (idx === -1) break;
            const end = idx + term.length;
            if (!wordBoundary) {
                matches.push({ start: idx, end });
            } else {
                const before = idx > 0 ? normText[idx - 1] : "";
                const after = end < normText.length ? normText[end] : "";
                if (!isWordChar(before) && !isWordChar(after)) {
                    matches.push({ start: idx, end });
                }
            }
            from = idx + 1;
        }
    }
    matches.sort((a, b) => a.start - b.start);
    return matches;
}

/**
 * Generate a snippet around the first match of any query term in the text.
 *
 * Both the text and the query terms are normalized for matching, so diacritic
 * and letter-variant differences still produce a hit. The snippet is centered
 * on the first match and spans `contextChars` (default 150) characters of the
 * ORIGINAL text; "..." is prepended/appended when the window is truncated.
 *
 * `matchPositions` holds the character offsets (in the ORIGINAL text) of every
 * query-term match that falls inside the returned snippet window, for
 * highlighting. Matches outside the window are excluded. The substring itself
 * is returned verbatim (RTL direction is handled by the UI).
 *
 * @example
 * const r = extractSnippet("درسنا الجمع والطرح في الرياضيات", ["الجمع"]);
 * // r.snippet starts around "الجمع"
 */
export function extractSnippet(
    text: string,
    queryTerms: string[],
    contextChars = 150,
): { snippet: string; matchPositions: number[] } {
    if (!text) return { snippet: "", matchPositions: [] };

    const ctx = contextChars > 0 ? contextChars : 0;

    // No usable query terms → return the leading contextChars as a fallback.
    const terms = Array.from(
        new Set(queryTerms.map((t) => normalizeForSearch(t)).filter((t) => t.length > 0)),
    );
    if (terms.length === 0) {
        const snippet = text.length > ctx ? `${text.slice(0, ctx)}...` : text;
        return { snippet, matchPositions: [] };
    }

    const { normalized, origIndex } = normalizeForMatchWithMapping(text);

    // Prefer whole-word matches; fall back to substring matches if none.
    let matches = findTermMatches(normalized, terms, true);
    if (matches.length === 0) matches = findTermMatches(normalized, terms, false);

    if (matches.length === 0) {
        const snippet = text.length > ctx ? `${text.slice(0, ctx)}...` : text;
        return { snippet, matchPositions: [] };
    }

    // Center the window on the first match (mapped back to original coords).
    const first = matches[0];
    const normCenter = Math.floor((first.start + first.end) / 2);
    const origCenter = origIndex[normCenter] ?? text.length - 1;
    const half = Math.floor(ctx / 2);
    let winEnd = Math.min(text.length, origCenter + half);
    let winStart = Math.max(0, winEnd - ctx);
    winEnd = Math.min(text.length, winStart + ctx);

    const prefixEllipsis = winStart > 0;
    const suffixEllipsis = winEnd < text.length;
    const core = text.slice(winStart, winEnd);

    // Collect original-text offsets of matches that start inside the window.
    const matchPositions: number[] = [];
    for (const m of matches) {
        const origStart = origIndex[m.start];
        if (origStart === undefined) continue;
        if (origStart >= winStart && origStart < winEnd) {
            matchPositions.push(origStart);
        }
    }

    const snippet = `${prefixEllipsis ? "..." : ""}${core}${suffixEllipsis ? "..." : ""}`;
    return { snippet, matchPositions };
}

/* ----------------------- FTS query builders (Phase 2) ----------------------- */

/**
 * Build an FTS5 MATCH query string from free text. The input is normalized,
 * tokenized, and stripped of stopwords via {@link extractKeywords}; each
 * remaining term is given a `*` suffix for PREFIX matching — essential for
 * Arabic, where a user often types a word prefix or root and expects it to
 * match longer indexed words. Terms are OR-joined so any match ranks the row.
 *
 * Tokens from {@link extractKeywords} are lowercased, word-character-only
 * strings, so they are safe to emit UNQUOTED in FTS5 syntax: FTS5 keywords
 * (OR/AND/NOT/NEAR) are case-sensitive and uppercase, so lowercase tokens can
 * never collide with them.
 *
 * Returns `""` when no usable terms remain — the caller should fall back to
 * the LIKE path in that case.
 *
 * @example buildFts5Query("الجبر") // 'الجبر*'
 * @example buildFts5Query("الرياضيات والجبر") // 'الرياضيات* OR الجبر*'
 */
export function buildFts5Query(query: string): string {
    const terms = extractKeywords(query);
    if (terms.length === 0) return "";
    return terms.map((t) => `${t}*`).join(" OR ");
}

/**
 * Build a Postgres tsquery string (for `to_tsquery('simple', ...)`) from free
 * text. Like {@link buildFts5Query}, the input is normalized, tokenized, and
 * stopword-filtered. Each term uses the `:*` prefix operator so partial /
 * root-based Arabic queries match, and terms are OR-joined with `|`.
 *
 * `to_tsquery` is strict about syntax, but {@link extractKeywords} guarantees
 * clean word-character-only tokens, so the result is always well-formed. The
 * caller wraps the FTS query in try/catch to fall back to LIKE on any error.
 *
 * Returns `""` when no usable terms remain.
 *
 * @example buildTsQuery("الجبر") // 'الجبر:*'
 * @example buildTsQuery("الرياضيات والجبر") // 'الرياضيات:* | الجبر:*'
 */
export function buildTsQuery(query: string): string {
    const terms = extractKeywords(query);
    if (terms.length === 0) return "";
    return terms.map((t) => `${t}:*`).join(" | ");
}

/**
 * Build the normalized searchable text for a chunk: the concatenation of
 * `text + contextualSummary + keywords`, normalized via
 * {@link normalizeForSearch}. Stored in the `search_text` column and indexed
 * by FTS5 / GIN so that diacritics and Arabic letter variants match at query
 * time (the query is normalized the same way).
 *
 * @example buildChunkSearchText("الجبر", "مقدمة", ["معادلة"]) // 'الجبر مقدمة معادله'
 */
export function buildChunkSearchText(
    text: string,
    contextualSummary: string,
    keywords: string[],
): string {
    return normalizeForSearch([text, contextualSummary, keywords.join(" ")].join(" "));
}

/**
 * Build the normalized searchable text for a node: `title + content`,
 * normalized via {@link normalizeForSearch}.
 *
 * @example buildNodeSearchText("الدرس الأول", "محتوى الدرس") // 'الدرس الاول محتوى الدرس'
 */
export function buildNodeSearchText(title: string, content: string): string {
    return normalizeForSearch([title, content].join(" "));
}