"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoadSampleButton({ label = "تحميل بيانات تجريبية" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/seed", { method: "POST" });
      const d = (await r.json()) as { ok: boolean; error?: string };
      if (!d.ok) throw new Error(d.error ?? "failed");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={load}
        disabled={busy}
        className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
      >
        {busy ? "جارٍ التحميل…" : `✦ ${label}`}
      </button>
      {err ? <span className="text-xs text-rose-600">⚠ {err}</span> : null}
    </span>
  );
}
