"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  COUNTRIES,
  GRADES,
  SUBJECTS,
  STAGE_LABELS_AR,
  STAGE_NAMES,
} from "@/shared/util/domain";
import { Card, SectionTitle, Badge } from "@/shared/ui/ui";

type Phase = "idle" | "checking" | "exists" | "processing" | "done" | "error";

interface StageState {
  status: "pending" | "running" | "ok" | "skipped" | "failed" | "warning";
  detail?: string;
}

const ORDER: typeof STAGE_NAMES = ["parse", "enrich", "build", "embed", "validate", "save"];

export default function UploadPage() {
  const router = useRouter();
  const [countryId, setCountryId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<"bump" | "incremental">("bump");
  const [phase, setPhase] = useState<Phase>("idle");
  const [existInfo, setExistInfo] = useState<{ version: number } | null>(null);
  const [stages, setStages] = useState<Record<string, StageState>>({});
  const [error, setError] = useState("");
  const [result, setResult] = useState<null | { bookId: string; status: string }>(null);

  const canCheck = countryId && gradeId && subjectId && title.trim();

  // Lightweight existing-book pre-check as catalog fields change.
  async function runCheck() {
    if (!canCheck) return;
    setPhase("checking");
    setError("");
    try {
      const r = await fetch("/api/books/exists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countryId, gradeId, subjectId, title: title.trim() }),
      });
      const res = (await r.json()) as { ok: boolean; exists?: boolean; version?: number; error?: string };
      if (!res.ok) throw new Error(res.error ?? "failed");
      if (res.exists) {
        setExistInfo({ version: res.version ?? 0 });
        setPhase("exists");
      } else {
        setExistInfo(null);
        setPhase("idle");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  function onFiles(list: FileList | null) {
    if (!list) return;
    const arr = Array.from(list).filter((f) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith("text"));
    setFiles(arr);
  }

  function resetStages() {
    const s: Record<string, StageState> = {};
    for (const k of ORDER) s[k] = { status: "pending" };
    setStages(s);
  }

  function setStage(name: string, st: StageState) {
    setStages((prev) => ({ ...prev, [name]: st }));
  }

  // Simulated progress through Stages A–E. In a streamed/real run the server
  // would push stage transitions; here we animate deterministically and let the
  // server action return the authoritative final state.
  async function animate() {
    resetStages();
    for (const s of ORDER) {
      setStage(s, { status: "running" });
      await new Promise((r) => setTimeout(r, 260));
      setStage(s, { status: "ok" });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setResult(null);
    if (!files.length) {
      setError("اختر ملف Markdown واحد على الأقل");
      return;
    }
    setPhase("processing");
    await animate();
    try {
      const fd = new FormData();
      fd.set("countryId", countryId);
      fd.set("gradeId", gradeId);
      fd.set("subjectId", subjectId);
      fd.set("title", title.trim());
      fd.set("mode", mode);
      for (const f of files) fd.append("files", f);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const res = (await r.json()) as {
        ok: boolean;
        error?: string;
        bookId?: string;
        status?: string;
        stats?: { chunkCount: number };
      };
      if (!res.ok) {
        setError(res.error ?? "تعذّرت المعالجة");
        setStage("save", { status: "failed" });
        setPhase("error");
        return;
      }
      setStage("save", { status: "ok", detail: `${res.stats?.chunkCount ?? 0} مقطع` });
      setResult({ bookId: res.bookId!, status: res.status! });
      setPhase("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
    }
  }

  const totalSelected = useMemo(() => files.length, [files]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">رفع مناهج Markdown</h1>
        <p className="mt-1 text-sm text-slate-500">
          املأ بيانات الكتاب من القوائم الموحّدة (تمنع تكرار الأسماء) وارفع ملفًا واحدًا أو أكثر.
        </p>
      </header>

      <form onSubmit={submit} className="space-y-6">
        <Card>
          <SectionTitle sub="قوائم enum ثابتة تمنع ازدواجية مثل «السعودية» و«سعودية»">
            بيانات الكتاب
          </SectionTitle>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="الدولة">
              <select className={inputCls} value={countryId} onChange={(e) => setCountryId(e.target.value)}>
                <option value="">— اختر —</option>
                {COUNTRIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </Field>
            <Field label="الصف / المستوى">
              <select className={inputCls} value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
                <option value="">— اختر —</option>
                {GRADES.map((g) => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
              </select>
            </Field>
            <Field label="المادة الدراسية">
              <select className={inputCls} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">— اختر —</option>
                {SUBJECTS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </Field>
            <Field label="اسم الكتاب">
              <input
                className={inputCls}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: الرياضيات للصف السادس"
              />
            </Field>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={runCheck}
              disabled={!canCheck || phase === "checking"}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {phase === "checking" ? "جارٍ الفحص…" : "تحقق من وجود الكتاب"}
            </button>
            {existInfo ? (
              <Badge tone="amber">
                الكتاب موجود مسبقًا (الإصدار v{existInfo.version}). اختر وضع المعالجة بالأسفل.
              </Badge>
            ) : phase === "idle" && canCheck ? (
              <Badge tone="green">كتاب جديد — سيُعالج بالإصدار 1</Badge>
            ) : null}
          </div>
        </Card>

        {existInfo ? (
          <Card className="border-amber-200 bg-amber-50/40">
            <SectionTitle sub="الكتاب موجود في المخزن. اختر استراتيجية المعالجة">خيار المعالجة</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              <ModeOption
                active={mode === "bump"}
                onClick={() => setMode("bump")}
                title="إنشاء إصدار جديد"
                desc="version bump مع الاحتفاظ بالإصدار القديم (isActive=false لمدة ≥30 يومًا). إعادة معالجة كاملة."
              />
              <ModeOption
                active={mode === "incremental"}
                onClick={() => setMode("incremental")}
                title="إعادة معالجة جزئية"
                desc="مقارنة contentHash لكل مقطع: إعادة تضمين المقاطع المتغيّرة فقط ونسخ متجهات الباقي (تكلفة API أقل)."
              />
            </div>
          </Card>
        ) : null}

        <Card>
          <SectionTitle sub="ملف Markdown واحد لكل وحدة/فصل. الدعم: .md .markdown .txt">
            الملفات
          </SectionTitle>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition hover:border-slate-400">
            <span className="text-3xl">📄</span>
            <span className="mt-2 text-sm font-medium text-slate-700">اسحب الملفات هنا أو اضغط للاختيار</span>
            <span className="text-xs text-slate-400">يدعم تحديد ملفات متعددة</span>
            <input
              type="file"
              multiple
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
          </label>
          {totalSelected > 0 ? (
            <ul className="mt-3 space-y-1">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-sm">
                  <span className="text-slate-700">{f.name}</span>
                  <span className="text-xs text-slate-400">{(f.size / 1024).toFixed(1)} KB</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card>
          <SectionTitle sub="شريط تقدم لكل مرحلة من مراحل خط الأنابيب الخمس">مراحل المعالجة</SectionTitle>
          <div className="space-y-2">
            {ORDER.map((s) => (
              <StageRow key={s} name={STAGE_LABELS_AR[s]} state={stages[s]} />
            ))}
          </div>
          {error ? (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">⚠ {error}</p>
          ) : null}
        </Card>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={phase === "processing" || !files.length}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {phase === "processing" ? "جارٍ المعالجة…" : "بدء المعالجة"}
          </button>
          {result ? (
            <div className="flex items-center gap-2">
              <Badge tone={result.status === "failed" ? "red" : "green"}>
                {result.status === "failed" ? "يحتاج مراجعة بشرية" : "اكتملت المعالجة"}
              </Badge>
              <button
                type="button"
                onClick={() => router.push(`/books/${result.bookId}`)}
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                الانتقال للمراجعة ←
              </button>
            </div>
          ) : null}
        </div>
      </form>
    </div>
  );
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

function ModeOption({ active, onClick, title, desc }: { active: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border p-4 text-right transition ${
        active ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <p className="flex items-center gap-2 font-semibold text-slate-800">
        <span className={active ? "text-amber-600" : "text-slate-300"}>{active ? "◉" : "○"}</span>
        {title}
      </p>
      <p className="mt-1 text-xs text-slate-500">{desc}</p>
    </button>
  );
}

function StageRow({ name, state }: { name: string; state?: StageState }) {
  const status = state?.status ?? "pending";
  const map: Record<string, { icon: string; cls: string }> = {
    pending: { icon: "○", cls: "text-slate-300" },
    running: { icon: "◐", cls: "text-blue-600 animate-spin" },
    ok: { icon: "✓", cls: "text-emerald-600" },
    skipped: { icon: "↷", cls: "text-slate-400" },
    failed: { icon: "✕", cls: "text-rose-600" },
    warning: { icon: "!", cls: "text-amber-600" },
  };
  const m = map[status] ?? map.pending;
  const barCls =
    status === "running" ? "bg-blue-500" : status === "ok" ? "bg-emerald-500" : status === "failed" ? "bg-rose-500" : "bg-slate-200";
  return (
    <div className="flex items-center gap-3">
      <span className={`w-5 text-center text-sm ${m.cls}`}>{m.icon}</span>
      <span className="w-32 text-sm text-slate-700">{name}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barCls}`}
          style={{ width: status === "pending" ? "0%" : status === "running" ? "60%" : "100%" }}
        />
      </div>
      <span className="w-24 text-left text-xs text-slate-400">{state?.detail ?? ""}</span>
    </div>
  );
}
