"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui";

export default function PublishControls({
  bookId,
  status,
  blocked,
  pendingReembedCount,
}: {
  bookId: string;
  status: string;
  blocked: boolean;
  pendingReembedCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"publish" | "reembed" | null>(null);
  const [msg, setMsg] = useState("");

  async function publish() {
    setBusy("publish");
    setMsg("");
    const r = await fetch(`/api/books/${bookId}/publish`, { method: "POST" });
    const res = (await r.json()) as { ok: boolean; reason?: string };
    setBusy(null);
    setMsg(res.ok ? "تم النشر ✅" : `تعذّر النشر: ${res.reason}`);
    if (res.ok) router.refresh();
  }

  async function reembed() {
    setBusy("reembed");
    setMsg("");
    const r = await fetch(`/api/jobs/reembed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookId }),
    });
    const res = (await r.json()) as { ok: boolean; processed?: number };
    setBusy(null);
    setMsg(`أُعيد تضمين ${res.processed ?? 0} مقطع`);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={reembed}
          disabled={busy !== null || pendingReembedCount === 0}
          className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-40"
          title="إعادة تضمين المقاطع المعلّقة فقط (التعديل اليدوي)"
        >
          {busy === "reembed" ? "…" : "↻ إعادة تضمين المعلّقة"}
        </button>
        <button
          type="button"
          onClick={publish}
          disabled={busy !== null || blocked}
          className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
          title={blocked ? "مغلق حتى اجتياز كل تحققات المرحلة (هـ)" : "اعتماد ونشر"}
        >
          {busy === "publish" ? "…" : "✓ اعتماد ونشر"}
        </button>
      </div>
      <div className="flex items-center gap-2 text-xs">
        {blocked ? (
          <Badge tone="red">مغلق: يحتاج مراجعة بشرية</Badge>
        ) : status === "published" ? (
          <Badge tone="green">منشور</Badge>
        ) : (
          <Badge tone="amber">جاهز للنشر</Badge>
        )}
        {pendingReembedCount > 0 ? (
          <Badge tone="violet">{pendingReembedCount} مقطع معلّق لإعادة التضمين</Badge>
        ) : null}
        {msg ? <span className="text-slate-500">{msg}</span> : null}
      </div>
    </div>
  );
}
