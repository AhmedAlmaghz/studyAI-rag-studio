"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { COUNTRIES, GRADES, SUBJECTS } from "@/shared/util/domain";
import { Card, SectionTitle, Badge } from "@/shared/ui/ui";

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

function Pill({ label, value, ok, fail }: { label: string; value?: string; ok?: boolean; fail?: boolean }) {
    const tone = fail ? "rose" : ok ? "emerald" : "slate";
    return (
        <div
            className={
                tone === "emerald"
                    ? "rounded-lg bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200"
                    : tone === "rose"
                        ? "rounded-lg bg-rose-50 px-3 py-2 ring-1 ring-rose-200"
                        : "rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200"
            }
        >
            <p className="text-[10px] text-slate-500">{label}</p>
            <p
                className={
                    tone === "emerald"
                        ? "text-sm font-semibold text-emerald-700"
                        : tone === "rose"
                            ? "text-sm font-semibold text-rose-700"
                            : "text-sm font-semibold text-slate-700"
                }
            >
                {value ?? (ok ? "✓ موجود" : "—")}
            </p>
        </div>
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

type Phase = "idle" | "uploading" | "done" | "error";

interface UploadResult {
    fileName: string;
    bookId: string;
    unitId: string;
    unitTitle: string;
    lessonsCount: number;
    version: number;
    warnings: string[];
}

export default function CurriculumPage() {
    const router = useRouter();
    const [countryId, setCountryId] = useState("ye");
    const [gradeId, setGradeId] = useState("g12_sc");
    const [subjectId, setSubjectId] = useState("physics");
    const [file, setFile] = useState<File | null>(null);
    const [phase, setPhase] = useState<Phase>("idle");
    const [error, setError] = useState("");
    const [validation, setValidation] = useState<{ errors: string[]; warnings: string[] } | null>(null);
    const [result, setResult] = useState<UploadResult | null>(null);
    const [previewText, setPreviewText] = useState("");
    const [recentBooks, setRecentBooks] = useState<
        { id: string; title: string; countryId: string; gradeId: string; subjectId: string; updatedAt: string }[]
    >([]);
    const [loadingBooks, setLoadingBooks] = useState(true);

    async function refreshBooks() {
        setLoadingBooks(true);
        try {
            const r = await fetch("/api/books", { cache: "no-store" });
            if (r.ok) {
                const res = (await r.json()) as {
                    books?: { id: string; title: string; countryId: string; gradeId: string; subjectId: string; updatedAt: string }[];
                };
                setRecentBooks((res.books ?? []).slice(0, 10));
            }
        } catch {
            /* ignore */
        } finally {
            setLoadingBooks(false);
        }
    }

    useEffect(() => {
        // Defer the initial fetch to a microtask so setState calls don't run
        // synchronously inside the effect body (cascading-render guard).
        queueMicrotask(() => {
            void refreshBooks();
        });
    }, []);

    function onFile(f: File | null) {
        if (!f) {
            setFile(null);
            setPreviewText("");
            return;
        }
        if (!/\.(md|markdown|txt)$/i.test(f.name)) {
            setError("يجب أن يكون الملف بصيغة .md أو .markdown أو .txt");
            return;
        }
        setError("");
        setFile(f);
        // Read locally for the live preview pane.
        f.text()
            .then((t) => setPreviewText(t))
            .catch(() => setPreviewText(""));
    }

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setError("");
        setValidation(null);
        setResult(null);
        if (!file) {
            setError("اختر ملف Markdown للمنهج أولاً");
            return;
        }
        setPhase("uploading");
        try {
            const fd = new FormData();
            fd.set("file", file);
            fd.set("countryId", countryId);
            fd.set("gradeId", gradeId);
            fd.set("subjectId", subjectId);
            const r = await fetch("/api/curriculum/upload", { method: "POST", body: fd });
            const res = (await r.json()) as {
                ok: boolean;
                error?: string;
                validation?: { errors: string[]; warnings: string[] };
            } & UploadResult;
            if (!res.ok) {
                setError(res.error ?? "فشل الرفع");
                if (res.validation) setValidation(res.validation);
                setPhase("error");
                return;
            }
            setResult(res as UploadResult);
            setPhase("done");
            await refreshBooks();
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            setPhase("error");
        }
    }

    const frontmatterOk = useMemo(() => {
        if (!previewText) return null;
        return /^---\s*\n[\s\S]*?\n---\s*\n/m.test(previewText);
    }, [previewText]);

    const lessonCount = useMemo(() => {
        if (!previewText) return 0;
        const matches = previewText.match(/^#\s+\S/gm);
        return matches ? matches.length : 0;
    }, [previewText]);

    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold">رفع المنهج الدراسي (Markdown)</h1>
                    <p className="mt-1 text-sm text-slate-500">
                        ارفع ملف ماركداون واحد لكل وحدة دراسية. التطبيق يستخرج الدروس ويُدخلها تلقائياً في قاعدة البيانات.
                    </p>
                </div>
                <a
                    href="/samples/physics_g12_u1.md"
                    download
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                    ⬇ تنزيل نموذج Markdown
                </a>
            </header>

            <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                    <SectionTitle sub="اختر الدولة والصف والمادة، ثم ارفع ملف .md واحد">بيانات المنهج</SectionTitle>
                    <form onSubmit={submit} className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
                            <Field label="المادة">
                                <select className={inputCls} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                                    {SUBJECTS.map((s) => (
                                        <option key={s.id} value={s.id}>{s.label}</option>
                                    ))}
                                </select>
                            </Field>
                        </div>

                        <Field label="ملف المنهج (Markdown)">
                            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-slate-400">
                                <span className="text-3xl">📘</span>
                                <span className="mt-2 text-sm font-medium text-slate-700">
                                    {file ? file.name : "اضغط لاختيار ملف .md"}
                                </span>
                                <span className="text-xs text-slate-400">
                                    {file
                                        ? `${(file.size / 1024).toFixed(1)} KB`
                                        : "يجب أن يحتوي على YAML frontmatter في الأعلى"}
                                </span>
                                <input
                                    type="file"
                                    accept=".md,.markdown,.txt,text/markdown,text/plain"
                                    className="hidden"
                                    onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                                />
                            </label>
                        </Field>

                        {file ? (
                            <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-3">
                                <Pill label="الترويسة (YAML)" ok={frontmatterOk === true} fail={frontmatterOk === false} />
                                <Pill label="دروس مكتشفة" value={lessonCount.toString()} ok={lessonCount > 0} />
                                <Pill label="اسم الملف" value={file.name} />
                            </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="submit"
                                disabled={phase === "uploading" || !file}
                                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {phase === "uploading" ? "جارٍ الرفع…" : "رفع ومعالجة"}
                            </button>
                            <a
                                href="/upload"
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                                مسار المعالجة الكامل (متقدم)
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
                                {validation?.warnings?.length ? (
                                    <ul className="mt-1 list-inside list-disc text-xs text-amber-700">
                                        {validation.warnings.map((w, i) => <li key={`w${i}`}>{w}</li>)}
                                    </ul>
                                ) : null}
                            </div>
                        ) : null}
                    </form>
                </Card>

                <Card>
                    <SectionTitle sub="البنية المتوقعة لملف المنهج">صيغة الملف</SectionTitle>
                    <pre dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                        {`---
country_id: "ye"
country_name: "اليمن"
grade_id: "g12_sc"
grade_name: "الثالث الثانوي - علمي"
book_id: "book_phy_p1"
book_name: "الفيزياء - الجزء الأول"
unit_id: "u_phy_01"
unit_title: "الوحدة الأولى: الحركة الدائرية"
unit_order: 1
---

# الدرس الأول: كمية التحرك الزاوي

- **صفحة:** 12
- **الكود:** \`les_phy_u1_l1\`
- **الكلمات المفتاحية:** \`فيزياء,زخم_زاوي\`

## المقدمة

نص الدرس...

## القوانين

- قانون 1
- قانون 2

---

# الدرس الثاني: الحركة الدائرية المنتظمة
...`}
                    </pre>
                    <p className="mt-2 text-xs text-slate-500">
                        كل عنوان <code dir="ltr"># </code> يُمثّل درساً مستقلاً. التطبيق يقسّم الملف تلقائياً ويُدخل كل درس كصف في جدول <code dir="ltr">nodes</code> مع تعيين <code dir="ltr">parentId</code> للوحدة.
                    </p>
                </Card>
            </div>

            {result ? (
                <Card className="border-emerald-200 bg-emerald-50/40">
                    <SectionTitle sub={`الملف: ${result.fileName}`}>نتيجة الرفع</SectionTitle>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <Stat label="الوحدة" value={result.unitTitle} />
                        <Stat label="عدد الدروس" value={result.lessonsCount} />
                        <Stat label="الإصدار" value={result.version} />
                        <Stat label="التحذيرات" value={result.warnings.length} tone={result.warnings.length ? "amber" : "green"} />
                    </div>
                    <div className="mt-4 flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => router.push(`/books/${result.bookId}`)}
                            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
                        >
                            الانتقال لمراجعة الكتاب ←
                        </button>
                        <span className="text-xs text-slate-500">
                            تم حفظ <code dir="ltr" className="rounded bg-slate-100 px-1">{result.lessonsCount + 1}</code> عقدة في قاعدة البيانات
                        </span>
                    </div>
                </Card>
            ) : null}

            {file && previewText ? (
                <Card>
                    <SectionTitle sub="معاينة سريعة لمحتوى الملف قبل الرفع">معاينة الملف</SectionTitle>
                    <pre dir="ltr" className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-800">
                        {previewText}
                    </pre>
                </Card>
            ) : null}

            <Card>
                <SectionTitle sub="الكتب/الوحدات المرفوعة مؤخراً">السجل الأخير</SectionTitle>
                {loadingBooks ? (
                    <p className="text-sm text-slate-500">جارٍ التحميل…</p>
                ) : recentBooks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                        لا توجد كتب بعد. ابدأ برفع ملف Markdown من النموذج أعلاه.
                    </div>
                ) : (
                    <ul className="divide-y divide-slate-100">
                        {recentBooks.map((b) => (
                            <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                                <div>
                                    <p className="font-semibold text-slate-800">{b.title}</p>
                                    <p className="text-xs text-slate-500">
                                        {b.countryId} · {b.gradeId} · {b.subjectId} · {new Date(b.updatedAt).toLocaleString("ar-EG")}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => router.push(`/books/${b.id}`)}
                                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                    مراجعة
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </div>
    );
}