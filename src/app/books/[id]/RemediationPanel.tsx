"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RemediationItem } from "@/lib/remediation";

export default function RemediationPanel({
  bookId,
  items,
}: {
  bookId: string;
  items: RemediationItem[];
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string>("");

  async function apply(item: RemediationItem) {
    if (!item.autoFix) return;
    setBusy(item.key);
    setLastResult("");
    try {
      const r = await fetch(`/api/books/${bookId}/remediate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: item.autoFix.kind, payload: item.autoFix.payload }),
      });
      const d = (await r.json()) as { ok: boolean; summary?: string; error?: string };
      setLastResult(d.ok ? d.summary ?? "تم" : `فشل: ${d.error}`);
      if (d.ok) {
        setConfirming(null);
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  }

  if (!items.length) {
    return (
      <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
        ✓ لا توجد ملاحظات — اجتاز الكتاب كل التحققات ويمكن نشره.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {lastResult ? (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">ℹ {lastResult}</p>
      ) : null}
      {items.map((item) => {
        const isOpen = confirming === item.key;
        return (
          <div
            key={item.key}
            className={`rounded-xl border p-4 ${
              item.level === "error" ? "border-rose-200 bg-rose-50/40" : "border-amber-200 bg-amber-50/40"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                      item.level === "error" ? "bg-rose-500" : "bg-amber-500"
                    }`}
                  >
                    {item.level === "error" ? "خطأ" : "تحذير"}
                  </span>
                  {item.title}
                </p>
                {item.location.nodeTitle ? (
                  <p className="mt-1 text-xs text-slate-500">
                    📍 {item.location.nodeTitle}
                    {item.location.nodePath ? <span className="font-mono"> · {item.location.nodePath}</span> : null}
                    {item.location.sourceLines ? <span> · {item.location.sourceLines}</span> : null}
                  </p>
                ) : null}
              </div>
            </div>

            <p className="mt-2 text-sm text-slate-700">{item.diagnosis}</p>

            {item.location.preview ? (
              <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap rounded-lg bg-white/70 p-2 font-mono text-[11px] leading-relaxed text-slate-600">
                {item.location.preview}
                {item.location.preview.length >= 180 ? "…" : ""}
              </pre>
            ) : null}

            <div className="mt-2 rounded-lg bg-white/60 p-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">كيف تُصلح يدوياً: </span>
              {item.instructions}
            </div>

            {item.autoFix ? (
              <div className="mt-3">
                {!isOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirming(item.key)}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    🔧 {item.autoFix.label}
                  </button>
                ) : (
                  <div className="rounded-lg border border-slate-300 bg-white p-3">
                    <p className="text-xs font-bold text-slate-800">سيقوم النظام بالتالي:</p>
                    <p className="mt-1 text-xs text-slate-600">{item.autoFix.consequence}</p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => apply(item)}
                        disabled={busy === item.key}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busy === item.key ? "جارٍ التطبيق…" : "✓ موافقة وتطبيق"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-slate-400">هذا الخطأ يتطلب تعديلاً يدوياً (لا إصلاح تلقائي آمن).</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
