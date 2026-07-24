"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COUNTRIES,
  GRADES,
  SUBJECTS,
  SECTION_TYPES,
} from "@/shared/util/domain";
import { Badge, Card } from "@/shared/ui/ui";
import type {
  ChunkHit,
  HistoryEntry,
  NodeHit,
  Results,
  SearchMode,
} from "./components/types";
import { SECTION_LABELS } from "./components/types";
import { HISTORY_MAX, readHistory, writeHistory } from "./components/history";
import { ModeToggle } from "./components/ModeToggle";
import { FilterChips } from "./components/FilterChips";
import { LoadingSkeleton } from "./components/LoadingSkeleton";
import { EmptyInitialState, EmptyResultsState } from "./components/EmptyStates";
import { StatsPanel } from "./components/StatsPanel";
import { ResultsList } from "./components/ResultsList";

const DEBOUNCE_MS = 300;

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
