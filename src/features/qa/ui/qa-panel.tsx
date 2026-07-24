"use client";

import { useState } from "react";
import { Badge, Card, SectionTitle } from "@/components/ui";

interface QaResult {
  evaluated: number;
  hitRateAt5: number;
  mrr: number;
  embeddingTask: string;
  sample: Array<{ q: string; expected: string | null; top: string | null; hit: boolean }>;
}

export default function QaPanel({ bookId }: { bookId: string }) {
  const [busy, setBusy] = useState<"gen" | "run" | null>(null);
  const [generated, setGenerated] = useState<number | null>(null);
  const [result, setResult] = useState<QaResult | null>(null);
  const [err, setErr] = useState("");

  async function gen() {
    setBusy("gen");
    setErr("");
    try {
      const r = await fetch(`/api/qa/${bookId}`, { method: "POST" });
      const d = (await r.json()) as { ok: boolean; generated?: number; error?: string };
      if (!d.ok) throw new Error(d.error ?? "failed");
      setGenerated(d.generated ?? 0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function run() {
    setBusy("run");
    setErr("");
    try {
      const r = await fetch(`/api/qa/${bookId}?run=true`);
      const d = (await r.json()) as QaResult & { ok: boolean; error?: string };
      if (!d.ok) throw new Error(d.error ?? "failed");
      setResult(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <SectionTitle sub="خطة اختبار الجودة (التسليم 8): 50 سؤالًا مرجعيًا لكل كتاب، تُقاس بدقة الهيكلة عبر hit-rate@5 و MRR">
        اختبار جودة الاستخلاص
      </SectionTitle>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={gen}
          disabled={busy !== null}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy === "gen" ? "…" : "① توليد الأسئلة المرجعية"}
        </button>
        <button
          type="button"
          onClick={run}
          disabled={busy !== null}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy === "run" ? "…" : "② تشغيل تقييم الاسترجاع"}
        </button>
        {generated !== null ? <Badge tone="green">{generated} سؤال</Badge> : null}
        <Badge tone="violet">RETRIEVAL_QUERY</Badge>
      </div>

      {err ? <p className="mt-2 text-xs text-rose-600">⚠ {err}</p> : null}

      {result ? (
        <div className="mt-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <Metric label="مُقيَّمة" value={String(result.evaluated)} />
            <Metric label="Hit-Rate@5" value={(result.hitRateAt5 * 100).toFixed(0) + "%"} />
            <Metric label="MRR" value={result.mrr.toFixed(3)} />
          </div>
          <p className="mt-3 text-xs text-slate-500">
            عيّنة من النتائج (✓ = الإصابة ضمن أعلى 5، ✕ = خارجها):
          </p>
          <ul className="mt-2 space-y-1.5">
            {result.sample.map((s, i) => (
              <li key={i} className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                <span className={s.hit ? "text-emerald-600" : "text-rose-500"}>{s.hit ? "✓" : "✕"}</span>
                <div>
                  <p className="text-slate-700">{s.q}</p>
                  <p className="text-[10px] text-slate-400">
                    المتوقع: {s.expected ?? "—"} · الأعلى: {s.top ?? "—"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <p className="text-lg font-bold text-slate-800">{value}</p>
      <p className="text-[10px] text-slate-400">{label}</p>
    </div>
  );
}
