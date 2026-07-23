"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  COUNTRIES,
  GRADES,
  SUBJECTS,
  SECTION_TYPES,
} from "@/lib/domain";
import { Badge, Card } from "@/components/ui";
import { extractKeywords, normalizeForSearch } from "@/lib/arabic-text";

/* ----------------------------- Types ----------------------------- */

type SearchMode = "keyword" | "semantic" | "hybrid";

interface ChunkHit {
  chunkId: string;
  bookId: string;
  bookTitle: string;
  text: string;
  contextualSummary: string;
  keywords: string[];
  sectionType: string;
  pageNumber: number | null;
  countryId: string;
  gradeId: string;
  subjectId: string;
  score: number;
  /** Optional server-computed snippet (Phase 3). */
  snippet?: string;
  /** Optional match positions inside the snippet (offsets in the original `text`). */
  matchPositions?: number[];
  /** Source channels that contributed to this hit's score (e.g. ["keyword","semantic"]). */
  sources?: string[];
  /** Optional fused RRF score (alias of `score` when RRF was applied). */
  rrfScore?: number;
}

interface NodeHit {
  nodeId: string;
  bookId: string;
  bookTitle: string;
  title: string;
  content: string;
  type: string;
  path: string;
  pageNumber: number | null;
  score: number;
  /** Optional server-computed snippet (Phase 3). */
  snippet?: string;
  /** Match positions inside the snippet (offsets in `content`). */
  matchPositions?: number[];
}

interface SearchStats {
  totalCandidatesFetched?: number;
  totalAfterFilter?: number;
  totalWithEmbeddings?: number;
  emptyOrShortEmbeddings?: number;
  /** For Firestore backend: which path produced the results. */
  backend?: "vector_index" | "in_memory";
}

interface Results {
  /** Phase 3 canonical names. */
  chunks?: ChunkHit[];
  nodes?: NodeHit[];
  /** Back-compat aliases (Phase 1–2 shape). */
  chunkHits?: ChunkHit[];
  nodeHits?: NodeHit[];
  mode: SearchMode;
  modeUsed: SearchMode;
  total: number;
  /** Phase 3 canonical name. */
  searchTimeMs?: number;
  /** Back-compat alias. */
  tookMs?: number;
  fellBack: boolean;
  error?: string;
  stats?: SearchStats;
}

interface HistoryEntry {
  q: string;
  ts: number;
}

/* ----------------------------- Constants ----------------------------- */

const SECTION_LABELS: Record<string, string> = {
  explanation: "شرح",
  exercise: "تمرين",
  activity: "نشاط",
  tip: "نصيحة",
  illustration: "وسيلة إيضاح",
  definition: "تعريف",
  example: "مثال",
  summary: "ملخص",
  intro: "مقدمة",
  other: "أخرى",
};

const HISTORY_KEY = "curriculum.searchHistory.v1";
const HISTORY_MAX = 5;
const DEBOUNCE_MS = 300;

/* ----------------------------- Helpers ----------------------------- */

/** Escape HTML special characters. Only `<mark>` is allowed as a tag downstream. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, '&#39;')
}
/**
 * Highlight a snippet using server-provided `matchPositions` (offsets in the
 * ORIGINAL `text`, not the snippet). The snippet may have "..." prepended or
 * appended; offsets in the window are relative to the original text so we
 * shift them by the window-start index. Falls back to client-side term
 * matching if no positions are provided.
 */
function highlightSnippet(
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

/** Find the length of a match at the given index in the core text. */
function findMatchLen(core: string, idx: number, query: string): number {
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
function clientSideHighlight(escapedText: string, query: string): string {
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

/** Highlight a plain field (title) without server positions. */
function highlightPlain(text: string, query: string): string {
  return clientSideHighlight(escapeHtml(text), query);
}

/** Read the search history from localStorage. */
function readHistory(): HistoryEntry[] {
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
          q: (item as { q: string }).q,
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
function writeHistory(items: HistoryEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)));
  } catch {
    /* ignore quota / privacy errors */
  }
}

/** True when a source name is "keyword"-like (FTS) or "semantic"-like (Vector). */
function sourceTone(s: string): "blue" | "violet" {
  return s === "semantic" ? "violet" : "blue";
}

function sourceLabel(s: string): string {
  return s === "semantic" ? "Vector" : "FTS";
}

/* ----------------------------- Component ----------------------------- */

export default function SearchPage() {
  // Query + mode
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<SearchMode>("hybrid");
  // Filters
  const [country, setCountry] = useState("");
  const [grade, setGrade] = useState("");
  const [subject, setSubject] = useState("");
  const [type, setType] = useState("");
  // Results
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);
  // UI state
  const [showStats, setShowStats] = useState(false);
  // History is read once on first render via the lazy initializer. This avoids
  // a setState-in-effect pattern and keeps the SSR/CSR boundary clean.
  const [history, setHistory] = useState<HistoryEntry[]>(() => readHistory());
  // Refs
  const reqId = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Persist a query into history (debounced; called after a successful search).
  const pushHistory = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setHistory((prev) => {
      const next = [
        { q: trimmed, ts: Date.now() },
        ...prev.filter((h) => h.q !== trimmed),
      ].slice(0, HISTORY_MAX);
      writeHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    writeHistory([]);
  }, []);

  // Build query string for the API.
  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    p.set("mode", mode);
    if (country) p.set("country", country);
    if (grade) p.set("grade", grade);
    if (subject) p.set("subject", subject);
    if (type) p.set("type", type);
    return p.toString();
  }, [q, mode, country, grade, subject, type]);

  // Debounced instant search. To satisfy React 19's
  // `react-hooks/set-state-in-effect` rule, we never call setState
  // synchronously inside the effect body. Instead, the loading state is set
  // inside the setTimeout callback (which is treated as an async subscriber
  // to the network). When the query is cleared, we kick the cleanup work to
  // a microtask via queueMicrotask so the setState calls are also deferred.
  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) {
      // Defer the empty-state reset to the next microtask so the calls are
      // not synchronous relative to the effect body.
      queueMicrotask(() => {
        setLoading(false);
        setResults((prev) => (prev ? null : prev));
      });
      return;
    }
    const id = ++reqId.current;
    const timer = setTimeout(() => {
      // Inside the (async) callback, the setState calls are allowed.
      setLoading(true);
      void (async () => {
        try {
          const r = await fetch(`/api/search?${qs}`);
          const d = (await r.json()) as Results;
          if (reqId.current === id) {
            setResults(d);
            setLoading(false);
            pushHistory(q);
          }
        } catch {
          if (reqId.current === id) setLoading(false);
        }
      })();
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [qs, q, pushHistory]);

  // Keyboard shortcuts: "/" focuses the input, Esc clears it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Ignore when typing in a non-input element (textarea, contenteditable, etc.)
      const t = e.target as HTMLElement | null;
      const inField = !!t && (
        t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" ||
        t.isContentEditable
      );
      if (e.key === "/" && !inField) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (e.key === "Escape") {
        if (document.activeElement === inputRef.current || (q.length > 0 && inField)) {
          setQ("");
          inputRef.current?.blur();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q]);

  // Back-compat: pick the newer field if present, fall back to the old one.
  const chunkResults: ChunkHit[] = results?.chunks ?? results?.chunkHits ?? [];
  const nodeResults: NodeHit[] = results?.nodes ?? results?.nodeHits ?? [];
  const totalShown = results?.total ?? chunkResults.length + nodeResults.length;
  const searchTime = results?.searchTimeMs ?? results?.tookMs ?? 0;

  const hasQuery = q.trim().length > 0;
  const hasActiveFilters = !!(country || grade || subject || type);
  const isInputEmpty = !hasQuery;

  const clearAllFilters = useCallback(() => {
    setCountry("");
    setGrade("");
    setSubject("");
    setType("");
  }, []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">🔍 البحث المتقدم</h1>
        <p className="mt-1 text-sm text-slate-500">
          بحث لحظي في كل الكتب — نصّياً أو دلالياً (بالمعنى) أو هجيناً يجمع أفضل ما في الاثنين.
        </p>
      </header>

      <Card>
        {/* Search box */}
        <div className="relative">
          <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xl text-slate-400">
            🔍
          </span>
          <input
            ref={inputRef}
            autoFocus
            type="text"
            className="w-full rounded-xl border border-slate-300 py-3 ps-12 pe-4 text-base outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
            placeholder="ابحث عن أي شيء… مثال: «جمع الكسور» أو «ما هو الكسر العشري»"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="استعلام البحث"
          />
          {loading && hasQuery ? (
            <span className="absolute end-4 top-1/2 -translate-y-1/2 text-xs text-slate-400">
              <span className="ms-2 inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400 align-middle" />
              جارٍ البحث…
            </span>
          ) : hasQuery ? (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full px-2 py-0.5 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="مسح الاستعلام"
            >
              ✕
            </button>
          ) : null}
        </div>

        {/* History suggestions (only when input is empty). */}
        {isInputEmpty && history.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">آخر عمليات البحث:</span>
            {history.map((h) => (
              <button
                key={`${h.ts}-${h.q}`}
                type="button"
                onClick={() => setQ(h.q)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-slate-400 hover:bg-slate-50"
              >
                {h.q}
              </button>
            ))}
            <button
              type="button"
              onClick={clearHistory}
              className="text-xs text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"
            >
              مسح السجل
            </button>
          </div>
        ) : null}

        {/* Mode toggle + meta */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ModeToggle value={mode} onChange={setMode} />
          {results?.fellBack ? (
            <Badge tone="amber">تم التحويل للبحث بالكلمات — الذكاء الاصطناعي غير مفعّل</Badge>
          ) : null}
          {results && hasQuery && !loading ? (
            <span className="text-xs text-slate-500">
              بحث {totalShown} نتيجة في {searchTime} مللي ثانية
            </span>
          ) : null}
          {results ? (
            <button
              type="button"
              onClick={() => setShowStats((s) => !s)}
              className="ms-auto text-xs text-slate-400 underline-offset-2 hover:text-slate-700 hover:underline"
            >
              {showStats ? "إخفاء الإحصائيات" : "إحصائيات"}
            </button>
          ) : null}
        </div>

        {/* Filter chips */}
        <div className="mt-4 space-y-2">
          <FilterChips
            label="الدولة"
            options={COUNTRIES}
            value={country}
            onChange={setCountry}
          />
          <FilterChips
            label="الصف"
            options={GRADES}
            value={grade}
            onChange={setGrade}
          />
          <FilterChips
            label="المادة"
            options={SUBJECTS}
            value={subject}
            onChange={setSubject}
          />
          <FilterChips
            label="النوع"
            options={SECTION_TYPES.map((s) => ({ id: s, label: SECTION_LABELS[s] ?? s }))}
            value={type}
            onChange={setType}
          />
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              ✕ مسح الفلاتر
            </button>
          ) : null}
        </div>
      </Card>

      {/* Stats panel */}
      {results && showStats ? <StatsPanel results={results} /> : null}

      {/* Results / states */}
      {!hasQuery ? (
        <EmptyInitialState history={history} onPickHistory={setQ} />
      ) : results?.error ? (
        <Card>
          <div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-inset ring-rose-200">
            ⚠ {results.error}
          </div>
        </Card>
      ) : loading ? (
        <LoadingSkeleton />
      ) : results && totalShown === 0 ? (
        <EmptyResultsState query={q} onClearFilters={clearAllFilters} hasActiveFilters={hasActiveFilters} />
      ) : (
        <ResultsList
          chunkHits={chunkResults}
          nodeHits={nodeResults}
          query={q}
          mode={results?.modeUsed ?? "keyword"}
        />
      )}

      {/* Footer hint */}
      <p className="text-center text-[11px] text-slate-400">
        اضغط <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">/</kbd> للتركيز على البحث ·{" "}
        <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> للمسح
      </p>
    </div>
  );
}

/* ----------------------------- Subcomponents ----------------------------- */

function ModeToggle({
  value,
  onChange,
}: {
  value: SearchMode;
  onChange: (m: SearchMode) => void;
}) {
  // Mobile (<640px): dropdown. Desktop (≥640px): segmented control.
  return (
    <>
      <div className="hidden sm:flex overflow-hidden rounded-lg border border-slate-200">
        <ModeButton active={value === "keyword"} onClick={() => onChange("keyword")}>
          ⌨️ كلمات مفتاحية
        </ModeButton>
        <ModeButton active={value === "hybrid"} onChange={onChange} value="hybrid">
          ✨ ذكي
        </ModeButton>
        <ModeButton active={value === "semantic"} onClick={() => onChange("semantic")}>
          🧠 دلالي
        </ModeButton>
      </div>
      <label className="block sm:hidden">
        <span className="sr-only">وضع البحث</span>
        <select
          className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          value={value}
          onChange={(e) => onChange(e.target.value as SearchMode)}
        >
          <option value="keyword">⌨️ كلمات مفتاحية</option>
          <option value="hybrid">✨ ذكي (افتراضي)</option>
          <option value="semantic">🧠 دلالي</option>
        </select>
      </label>
    </>
  );

  function ModeButton({
    active,
    onClick,
    onChange,
    value,
    children,
  }: {
    active: boolean;
    onClick?: () => void;
    onChange?: (m: SearchMode) => void;
    value?: SearchMode;
    children: React.ReactNode;
  }) {
    return (
      <button
        type="button"
        onClick={onClick ?? (onChange && value ? () => onChange(value) : undefined)}
        className={`relative px-3 py-1.5 text-xs font-semibold transition ${active ? "bg-slate-900 text-white" : "bg-white text-slate-500 hover:bg-slate-50"
          }`}
      >
        {children}
        {value === "hybrid" ? (
          <span
            className={`ms-1.5 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold ${active ? "bg-amber-300 text-amber-900" : "bg-amber-100 text-amber-800"
              }`}
          >
            افتراضي
          </span>
        ) : null}
      </button>
    );
  }
}

function FilterChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-1.5 shrink-0 text-[11px] font-semibold text-slate-500">{label}</span>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <Chip
          active={!value}
          onClick={() => onChange("")}
          label="الكل"
        />
        {options.map((o) => (
          <Chip
            key={o.id}
            active={value === o.id}
            onClick={() => onChange(value === o.id ? "" : o.id)}
            label={o.label}
          />
        ))}
      </div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1 text-xs transition ${active
        ? "border-slate-900 bg-slate-900 font-semibold text-white"
        : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-50"
        }`}
    >
      {label}
    </button>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-4 w-1/3 rounded bg-slate-200" />
            <div className="flex gap-1.5">
              <div className="h-4 w-12 rounded-full bg-slate-200" />
              <div className="h-4 w-12 rounded-full bg-slate-200" />
            </div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="h-3 w-full rounded bg-slate-100" />
            <div className="h-3 w-5/6 rounded bg-slate-100" />
            <div className="h-3 w-4/6 rounded bg-slate-100" />
          </div>
        </Card>
      ))}
    </div>
  );
}

function EmptyInitialState({
  history,
  onPickHistory,
}: {
  history: HistoryEntry[];
  onPickHistory: (q: string) => void;
}) {
  return (
    <Card>
      <div className="space-y-3 py-6 text-center text-sm text-slate-500">
        <p className="text-3xl">📚</p>
        <p className="font-semibold text-slate-700">ابدأ الكتابة للبحث الفوري في محتوى الكتب</p>
        <p>يمكنك البحث عن مفاهيم، دروس، تمارين، أو أسئلة كاملة.</p>
        <ul className="mx-auto mt-3 max-w-md space-y-1 text-xs text-slate-400">
          <li>• جرّب: «المعادلات الخطية»، «قانون نيوتن الثاني»، «حركة الكواكب»</li>
          <li>• بدّل بين الوضع النصّي والذكي (الهجين) لمقارنة النتائج</li>
          <li>• استخدم الفلاتر أعلاه لتضييق نطاق البحث حسب الدولة أو الصف أو المادة</li>
        </ul>
        {history.length > 0 ? (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-slate-500">أو أكمل من حيث توقفت:</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {history.map((h) => (
                <button
                  key={`init-${h.ts}-${h.q}`}
                  type="button"
                  onClick={() => onPickHistory(h.q)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-slate-400 hover:bg-slate-50"
                >
                  {h.q}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function EmptyResultsState({
  query,
  onClearFilters,
  hasActiveFilters,
}: {
  query: string;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}) {
  return (
    <Card>
      <div className="space-y-2 py-10 text-center text-sm text-slate-500">
        <p className="text-3xl">🤔</p>
        <p className="font-semibold text-slate-700">لا توجد نتائج لـ «{query}»</p>
        <p>جرّب كلمات مختلفة، أو تحقق من الإملاء، أو أزل بعض الفلاتر.</p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-2 text-xs font-semibold text-slate-700 underline-offset-2 hover:underline"
          >
            إزالة كل الفلاتر
          </button>
        ) : null}
      </div>
    </Card>
  );
}

function StatsPanel({ results }: { results: Results }) {
  const stats = results.stats;
  const sourceCounts = countSources([
    ...(results.chunks ?? results.chunkHits ?? []),
  ]);
  const fts = sourceCounts["keyword"] ?? 0;
  const vec = sourceCounts["semantic"] ?? 0;
  const both = sourceCounts["both"] ?? 0;

  return (
    <Card>
      <p className="mb-2 text-xs font-semibold text-slate-500">إحصائيات البحث</p>
      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <Stat label="الوضع المطلوب" value={results.mode} />
        <Stat label="الوضع المُنفَّذ" value={results.modeUsed} />
        <Stat
          label="وقت البحث"
          value={`${results.searchTimeMs ?? results.tookMs ?? 0} مللي ثانية`}
        />
        <Stat label="إجمالي النتائج" value={String(results.total ?? 0)} />
        {stats?.totalCandidatesFetched != null ? (
          <Stat label="مرشّحون مختارون" value={String(stats.totalCandidatesFetched)} />
        ) : null}
        {stats?.totalAfterFilter != null ? (
          <Stat label="بعد الفلترة" value={String(stats.totalAfterFilter)} />
        ) : null}
        {stats?.totalWithEmbeddings != null ? (
          <Stat label="بمتجهات" value={String(stats.totalWithEmbeddings)} />
        ) : null}
        {stats?.emptyOrShortEmbeddings != null ? (
          <Stat label="بدون متجه" value={String(stats.emptyOrShortEmbeddings)} />
        ) : null}
        {stats?.backend ? (
          <Stat
            label="وسيط البحث الدلالي"
            value={stats.backend === "vector_index" ? "Vector Index" : "In-Memory"}
          />
        ) : null}
      </dl>
      {(results.modeUsed === "hybrid" || results.modeUsed === "semantic") ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">المصادر:</span>
          <Badge tone="blue">FTS: {fts}</Badge>
          <Badge tone="violet">Vector: {vec}</Badge>
          {both > 0 ? <Badge tone="green">مشترك: {both}</Badge> : null}
        </div>
      ) : null}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

/** Count how many chunk hits came from each source (and from BOTH). */
function countSources(
  hits: ChunkHit[],
): { keyword: number; semantic: number; both: number } {
  let kw = 0;
  let sem = 0;
  let both = 0;
  for (const h of hits) {
    const sources = h.sources ?? [];
    const hasKw = sources.includes("keyword");
    const hasSem = sources.includes("semantic");
    if (hasKw && hasSem) both++;
    else if (hasKw) kw++;
    else if (hasSem) sem++;
    else kw++; // No sources => keyword-only path.
  }
  return { keyword: kw, semantic: sem, both };
}

function ResultsList({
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

function ChunkResultCard({
  hit,
  query,
  mode,
}: {
  hit: ChunkHit;
  query: string;
  mode: SearchMode;
}) {
  const snippet = hit.snippet ?? hit.text;
  const html = highlightSnippet(hit.text, hit.snippet, hit.matchPositions, query);
  const sources = hit.sources ?? [];
  return (
    <Link
      href={`/books/${hit.bookId}?chunk=${encodeURIComponent(hit.chunkId)}`}
      className="block rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-slate-800">{hit.bookTitle}</span>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          <Badge tone="blue">{SECTION_LABELS[hit.sectionType] ?? hit.sectionType}</Badge>
          {hit.pageNumber != null ? <Badge tone="slate">ص{hit.pageNumber}</Badge> : null}
          {sources.length > 0
            ? sources.map((s) => (
              <Badge key={s} tone={sourceTone(s)}>
                {sourceLabel(s)}
              </Badge>
            ))
            : null}
          <Badge tone="slate">score: {hit.score.toFixed(2)}</Badge>
          {mode === "semantic" ? (
            <Badge tone="violet">{Math.round(hit.score * 100)}%</Badge>
          ) : null}
        </div>
      </div>
      <p
        className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {hit.keywords.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {hit.keywords.slice(0, 5).map((k) => (
            <span
              key={k}
              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
            >
              {k}
            </span>
          ))}
        </div>
      ) : null}
      {/* Hidden copy of the snippet for screen readers / SEO when server snippet is empty. */}
      {hit.snippet ? (
        <span className="sr-only">مقتطف: {snippet}</span>
      ) : null}
    </Link>
  );
}

function NodeResultCard({
  hit,
  query,
}: {
  hit: NodeHit;
  query: string;
}) {
  return (
    <Link
      href={`/books/${hit.bookId}#node-${encodeURIComponent(hit.nodeId)}`}
      className="block rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="truncate text-sm font-semibold text-slate-800"
          dangerouslySetInnerHTML={{ __html: highlightPlain(hit.title, query) }}
        />
        <div className="flex shrink-0 items-center gap-1">
          <Badge tone="slate">{hit.type}</Badge>
          {hit.pageNumber != null ? <Badge tone="slate">ص{hit.pageNumber}</Badge> : null}
          <Badge tone="slate">score: {hit.score.toFixed(2)}</Badge>
        </div>
      </div>
      {hit.snippet ? (
        <p
          className="mt-1.5 line-clamp-2 text-xs text-slate-500"
          dangerouslySetInnerHTML={{
            __html: highlightSnippet(hit.content, hit.snippet, hit.matchPositions, query),
          }}
        />
      ) : null}
      {hit.path ? (
        <span className="mt-1 block font-mono text-[10px] text-slate-400">{hit.path}</span>
      ) : null}
    </Link>
  );
}
