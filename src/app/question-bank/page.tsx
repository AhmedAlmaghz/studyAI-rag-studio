"use client";

import { useEffect, useMemo, useState } from "react";
import { COUNTRIES, GRADES } from "@/lib/domain";
import { Card, SectionTitle, Badge } from "@/components/ui";

type Phase = "idle" | "uploading" | "done" | "error";

interface ImportResult {
    subject: { id: string; name: string; code: string };
    result: {
        subjectId: string;
        sectionsCreated: number;
        questionsCreated: number;
        questionsUpdated: number;
        totalQuestions: number;
        byDifficulty: Record<string, number>;
        byYear: Record<string, number>;
    };
    fileName: string;
}

interface BankListItem {
    id: string;
    name: string;
    code: string;
    countryId: string;
    gradeId: string;
    totalQuestionsCount: number;
    sectionsCount: number;
    updatedAt: string;
}

export default function QuestionBankPage() {
    const [countryId, setCountryId] = useState("ye");
    const [gradeId, setGradeId] = useState("g12_sc");
    const [file, setFile] = useState<File | null>(null);
    const [phase, setPhase] = useState<Phase>("idle");
    const [error, setError] = useState("");
    const [validation, setValidation] = useState<{ errors: string[]; warnings: string[] } | null>(null);
    const [result, setResult] = useState<ImportResult | null>(null);
    const [banks, setBanks] = useState<BankListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [previewingId, setPreviewingId] = useState<string | null>(null);
    const [previewData, setPreviewData] = useState<{
        sections: { id: string; title: string; orderIndex: number; questionsCount: number }[];
        questions: {
            id: string;
            questionText: string;
            options: string[];
            correctOptionIndex: number;
            difficulty: string;
            year: number | null;
            termName: string;
        }[];
    } | null>(null);

    async function refresh() {
        setLoading(true);
        try {
            const r = await fetch("/api/question-bank", { cache: "no-store" });
            const res = (await r.json()) as { ok: boolean; banks?: BankListItem[]; error?: string };
            if (res.ok && res.banks) setBanks(res.banks);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        // Defer the initial fetch to a microtask so setState calls don't run
        // synchronously inside the effect body (cascading-render guard).
        queueMicrotask(() => {
            void refresh();
        });
    }, []);

    function onFile(f: File | null) {
        if (!f) return setFile(null);
        if (!/\.json$/i.test(f.name)) {
            setError("يجب أن يكون الملف بصيغة .json");
            return;
        }
        setError("");
        setFile(f);
    }

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setError("");
        setValidation(null);
        setResult(null);
        if (!file) {
            setError("اختر ملف JSON أولاً");
            return;
        }
        setPhase("uploading");
        try {
            const fd = new FormData();
            fd.set("file", file);
            fd.set("countryId", countryId);
            fd.set("gradeId", gradeId);
            const r = await fetch("/api/question-bank/upload", { method: "POST", body: fd });
            const res = (await r.json()) as {
                ok: boolean;
                error?: string;
                validation?: { errors: string[]; warnings: string[] };
            } & ImportResult;
            if (!res.ok) {
                setError(res.error ?? "فشل الاستيراد");
                if (res.validation) setValidation(res.validation);
                setPhase("error");
                return;
            }
            setResult(res as ImportResult);
            setPhase("done");
            await refresh();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            setPhase("error");
        }
    }

    async function loadPreview(subjectId: string) {
        setPreviewingId(subjectId);
        setPreviewData(null);
        try {
            const r = await fetch(`/api/question-bank?subjectId=${encodeURIComponent(subjectId)}`, {
                cache: "no-store",
            });
            const res = (await r.json()) as {
                ok: boolean;
                sections: { id: string; title: string; orderIndex: number; questionsCount: number }[];
                questions: {
                    id: string;
                    questionText: string;
                    options: string[];
                    correctOptionIndex: number;
                    difficulty: string;
                    year: number | null;
                    termName: string;
                }[];
            };
            if (res.ok) setPreviewData({ sections: res.sections, questions: res.questions });
        } catch (e) {
            console.error(e);
        }
    }

    async function deleteBank(subjectId: string) {
        if (!confirm("هل أنت متأكد من حذف بنك الأسئلة بالكامل؟")) return;
        try {
            const r = await fetch(`/api/question-bank?subjectId=${encodeURIComponent(subjectId)}`, {
                method: "DELETE",
            });
            const res = (await r.json()) as { ok: boolean; error?: string };
            if (!res.ok) {
                alert(res.error ?? "فشل الحذف");
                return;
            }
            await refresh();
            if (previewingId === subjectId) {
                setPreviewingId(null);
                setPreviewData(null);
            }
        } catch (e) {
            alert(e instanceof Error ? e.message : String(e));
        }
    }

    const totalQuestions = useMemo(
        () => banks.reduce((s, b) => s + b.totalQuestionsCount, 0),
        [banks],
    );

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold">بنك الأسئلة الوزارية</h1>
                    <p className="mt-1 text-sm text-slate-500">
                        رفع ملفات JSON بصيغة موحّدة وحفظها في قاعدة البيانات كمرجع وحيد لأسئلة الوزارة.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Badge tone="blue">إجمالي بنوك الأسئلة: {banks.length}</Badge>
                    <Badge tone="violet">إجمالي الأسئلة: {totalQuestions.toLocaleString("ar-EG")}</Badge>
                </div>
            </header>

            <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                    <SectionTitle sub="اختر الدولة والصف ثم ارفع ملف JSON واحد أو أكثر">رفع بنك أسئلة</SectionTitle>
                    <form onSubmit={submit} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Field label="الدولة">
                                <select className={inputCls} value={countryId} onChange={(e) => setCountryId(e.target.value)}>
                                    {COUNTRIES.map((c) => (
                                        <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                </select>
                            </Field>
                            <Field label="الصف">
                                <select className={inputCls} value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
                                    {GRADES.map((g) => (
                                        <option key={g.id} value={g.id}>{g.label}</option>
                                    ))}
                                </select>
                            </Field>
                        </div>

                        <Field label="ملف بنك الأسئلة (JSON)">
                            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-slate-400">
                                <span className="text-3xl">📝</span>
                                <span className="mt-2 text-sm font-medium text-slate-700">
                                    {file ? file.name : "اضغط لاختيار ملف JSON"}
                                </span>
                                <span className="text-xs text-slate-400">
                                    {file ? `${(file.size / 1024).toFixed(1)} KB` : "يدعم ملفاً واحداً في كل عملية رفع"}
                                </span>
                                <input
                                    type="file"
                                    accept=".json,application/json"
                                    className="hidden"
                                    onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                                />
                            </label>
                        </Field>

                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="submit"
                                disabled={phase === "uploading" || !file}
                                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {phase === "uploading" ? "جارٍ الاستيراد…" : "استيراد الملف"}
                            </button>
                            <a
                                href="/samples/questions_physics_2024.json"
                                download
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                                ⬇ تنزيل نموذج JSON
                            </a>
                        </div>

                        {error ? (
                            <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                                <p className="font-semibold">⚠ {error}</p>
                                {validation?.errors?.length ? (
                                    <ul className="mt-1 list-inside list-disc text-xs">
                                        {validation.errors.map((e, i) => <li key={i}>{e}</li>)}
                                    </ul>
                                ) : null}
                            </div>
                        ) : null}
                    </form>
                </Card>

                <Card>
                    <SectionTitle sub="ما يجب أن يحتويه ملف JSON">بنية الملف المطلوبة</SectionTitle>
                    <pre dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                        {`{
  "subject_id": "subj_physics",
  "subject_name": "الفيزياء",
  "subject_code": "PHY",
  "sections": [
    { "id": "sec_phy_u1", "title": "الوحدة الأولى", "order_index": 1 }
  ],
  "questions": [
    {
      "id": "q_phy_2024_001",
      "subject_id": "subj_physics",
      "section_id": "sec_phy_u1",
      "question_text": "...",
      "options": ["أ", "ب", "ج", "د"],
      "correct_option_index": 1,
      "explanation": "...",
      "difficulty": "EASY|MEDIUM|HARD",
      "year": 2024,
      "term_name": "الدور الأول",
      "is_ministerial": true,
      "tags": "وسوم,مفصولة,بفواصل"
    }
  ]
}`}
                    </pre>
                    <p className="mt-2 text-xs text-slate-500">
                        تتم العملية داخل معاملة (transaction) واحدة، وتدعم الاستيراد المجمّع لآلاف الأسئلة دفعة واحدة.
                    </p>
                </Card>
            </div>

            {result ? (
                <Card className="border-emerald-200 bg-emerald-50/40">
                    <SectionTitle sub={`الملف: ${result.fileName}`}>نتيجة الاستيراد</SectionTitle>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <Stat label="المادة" value={result.subject.name} />
                        <Stat label="عدد الوحدات" value={result.result.sectionsCreated} />
                        <Stat label="أسئلة جديدة" value={result.result.questionsCreated} tone="green" />
                        <Stat label="أسئلة محدّثة" value={result.result.questionsUpdated} tone="amber" />
                    </div>
                    <div className="mt-4">
                        <p className="text-xs font-semibold text-slate-700">التوزيع حسب الصعوبة:</p>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs">
                            {Object.entries(result.result.byDifficulty).map(([k, v]) => (
                                <Badge key={k} tone="blue">{k}: {v}</Badge>
                            ))}
                        </div>
                    </div>
                </Card>
            ) : null}

            <Card>
                <SectionTitle sub="قائمة بنوك الأسئلة المرفوعة سابقاً">البنوك المرفوعة</SectionTitle>
                {loading ? (
                    <p className="text-sm text-slate-500">جارٍ التحميل…</p>
                ) : banks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                        لا توجد بنوك أسئلة بعد. ابدأ برفع ملف JSON من النموذج أعلاه.
                    </div>
                ) : (
                    <ul className="divide-y divide-slate-100">
                        {banks.map((b) => (
                            <li key={b.id} className="py-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="font-semibold text-slate-800">{b.name}</p>
                                        <p className="text-xs text-slate-500">
                                            الكود: {b.code} · {b.totalQuestionsCount.toLocaleString("ar-EG")} سؤال · {b.sectionsCount} وحدة
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Badge tone="blue">{b.countryId}</Badge>
                                        <Badge tone="violet">{b.gradeId}</Badge>
                                        <button
                                            type="button"
                                            onClick={() => loadPreview(b.id)}
                                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                        >
                                            عرض الأسئلة
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => deleteBank(b.id)}
                                            className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                                        >
                                            حذف
                                        </button>
                                    </div>
                                </div>
                                {previewingId === b.id && previewData ? (
                                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                        <p className="mb-2 text-xs font-semibold text-slate-600">
                                            {previewData.questions.length} سؤال · {previewData.sections.length} وحدة
                                        </p>
                                        <ul className="space-y-2">
                                            {previewData.questions.slice(0, 50).map((q) => (
                                                <li key={q.id} className="rounded-lg bg-white p-2 text-xs shadow-sm">
                                                    <p className="font-medium text-slate-800">{q.questionText}</p>
                                                    <ul className="mt-1 space-y-0.5">
                                                        {q.options.map((opt, idx) => (
                                                            <li
                                                                key={idx}
                                                                className={
                                                                    idx === q.correctOptionIndex
                                                                        ? "text-emerald-700"
                                                                        : "text-slate-600"
                                                                }
                                                            >
                                                                {idx === q.correctOptionIndex ? "✓ " : "○ "}
                                                                {opt}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                    <p className="mt-1 text-[10px] text-slate-400">
                                                        {q.difficulty} · {q.year ?? "—"} · {q.termName || "—"}
                                                    </p>
                                                </li>
                                            ))}
                                        </ul>
                                        {previewData.questions.length > 50 ? (
                                            <p className="mt-2 text-center text-xs text-slate-400">
                                                يعرض أول 50 سؤالاً من أصل {previewData.questions.length}
                                            </p>
                                        ) : null}
                                    </div>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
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

function Stat({ label, value, tone = "slate" }: { label: string; value: React.ReactNode; tone?: string }) {
    const TONE: Record<string, string> = {
        slate: "text-slate-700",
        green: "text-emerald-700",
        amber: "text-amber-700",
        blue: "text-blue-700",
        rose: "text-rose-700",
        violet: "text-violet-700",
    };
    return (
        <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
            <p className="text-[11px] text-slate-500">{label}</p>
            <p className={`mt-0.5 text-lg font-bold ${TONE[tone] ?? TONE.slate}`}>{value}</p>
        </div>
    );
}
