"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteBookButton({ bookId, title }: { bookId: string; title: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function del() {
    setBusy(true);
    await fetch(`/api/books/${bookId}`, { method: "DELETE" });
    router.refresh();
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
      >
        حذف
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className="text-slate-500">حذف «{title}»؟</span>
      <button
        type="button"
        onClick={del}
        disabled={busy}
        className="rounded-lg bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
      >
        {busy ? "…" : "نعم"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded-lg border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50"
      >
        إلغاء
      </button>
    </span>
  );
}
