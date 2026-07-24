"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, SectionTitle, Badge } from "@/shared/ui/ui";
import type { BackendChoice } from "@/features/settings/core/types";
import { DEFAULT_LLM_MODEL } from "@/shared/ai/ai-config";

interface Initial {
  activeBackend: BackendChoice;
  sqlDialect: "sqlite" | "postgres";
  firestoreConfigured: boolean;
  firestoreProjectId: string | null;
  fromEnv: boolean;
  aiMode: "live" | "mock";
  geminiKeySet: boolean;
  geminiKeyPreview: string | null;
  geminiLlmModel: string;
}

export default function SettingsForm({ initial }: { initial: Initial }) {
  const router = useRouter();
  const [backend, setBackend] = useState<BackendChoice>(initial.activeBackend);
  const [sa, setSa] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [llmModel, setLlmModel] = useState(initial.geminiLlmModel || DEFAULT_LLM_MODEL);
  const [busy, setBusy] = useState<null | "save" | "test" | "testGemini">(null);
  const [msg, setMsg] = useState("");

  async function save() {
    setBusy("save");
    setMsg("");
    const payload: Record<string, unknown> = { activeBackend: backend, geminiLlmModel: llmModel };
    if (sa.trim()) payload.firebaseSaJson = sa.trim();
    if (geminiKey.trim()) payload.geminiApiKey = geminiKey.trim();
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await r.json()) as { ok: boolean; error?: string; activeBackend?: string };
      if (!d.ok) throw new Error(d.error ?? "failed");
      setMsg("✓ تم الحفظ والتفعيل.");
      setGeminiKey("");
      router.refresh();
    } catch (e) {
      setMsg("⚠ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  }

  const [diag, setDiag] = useState<null | {
    keyValid: boolean;
    modelsCount: number;
    embeddingModels: string[];
    embedding2Available: boolean;
    embeddingDims: number | null;
  }>(null);

  async function testGemini() {
    setBusy("testGemini");
    setMsg("");
    setDiag(null);
    try {
      const r = await fetch("/api/settings/test-gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geminiKey.trim() ? { geminiApiKey: geminiKey.trim() } : {}),
      });
      const d = (await r.json()) as {
        ok: boolean;
        error?: string;
        message?: string;
        diagnostics?: {
          keyValid: boolean;
          modelsCount: number;
          embeddingModels: string[];
          embedding2Available: boolean;
          embeddingDims: number | null;
        };
      };
      if (d.diagnostics) setDiag(d.diagnostics);
      setMsg(d.ok ? d.message ?? "✓ نجح الاتصال." : "⚠ " + (d.error ?? "فشل غير معروف"));
      if (d.ok) {
        setGeminiKey("");
        router.refresh();
      }
    } catch (e) {
      setMsg("⚠ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setMsg("");
    try {
      const r = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sa.trim() ? { firebaseSaJson: sa.trim() } : {}),
      });
      const d = (await r.json()) as { ok: boolean; error?: string; projectId?: string };
      if (d.ok) setMsg(`✓ اتصال ناجح بـ Firestore (المشروع: ${d.projectId ?? "?"}). يمكنك الحفظ والتفعيل الآن.`);
      else setMsg("⚠ فشل الاتصال: " + (d.error ?? "غير معروف"));
    } catch (e) {
      setMsg("⚠ " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(null);
    }
  }

  const isFire = backend === "firestore";

  return (
    <Card>
      <SectionTitle sub="فعّال الآن: الشجرة/المقاطع/التضمينات تُحفظ حسب الخيار أدناه">
        قاعدة البيانات النشطة
      </SectionTitle>

      <div className="grid gap-3 md:grid-cols-3">
        <BackendOption
          active={isFire}
          recommended
          onClick={() => setBackend("firestore")}
          icon="🔥"
          title="Firebase (Firestore)"
          desc="الافتراضي للإنتاج. تخزين متجهي + بحث Vector Search جاهز للاستهلاك من أندرويد."
          tag={initial.firestoreConfigured ? "مُهيّأ" : "غير مُهيّأ"}
          tagTone={initial.firestoreConfigured ? "green" : "amber"}
        />
        <BackendOption
          active={backend === "postgres"}
          onClick={() => setBackend("postgres")}
          icon="🐘"
          title="PostgreSQL"
          desc={initial.sqlDialect === "postgres" ? "نشط حالياً عبر DATABASE_URL" : "يتطلب DATABASE_URL (أعد التشغيل)"}
          tag={initial.sqlDialect === "postgres" ? "متاح" : "غير متاح"}
          tagTone={initial.sqlDialect === "postgres" ? "green" : "slate"}
        />
        <BackendOption
          active={backend === "sqlite"}
          onClick={() => setBackend("sqlite")}
          icon="🪶"
          title="SQLite"
          desc={initial.sqlDialect === "sqlite" ? "ملف محلي نشط" : "للتطوير المحلي فقط"}
          tag={initial.sqlDialect === "sqlite" ? "متاح" : "غير متاح"}
          tagTone={initial.sqlDialect === "sqlite" ? "green" : "slate"}
        />
      </div>

      {initial.fromEnv ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          ✓ تم اكتشاف بيانات اعتماد Firebase من متغيرات البيئة. يمكنك إضافة حساب جديد هنا لتجاوزها.
        </p>
      ) : null}

      {/* Firebase credentials */}
      <div className="mt-5 rounded-xl border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-800">🔥 بيانات حساب خدمة Firebase</p>
        <p className="mt-0.5 text-xs text-slate-500">
          ارفع ملف JSON المُنزَّل من Firebase مباشرة، أو الصق محتواه يدوياً.
        </p>
        <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 hover:border-slate-400">
          <span>📁 اختر ملف حساب الخدمة (.json)</span>
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const text = await f.text();
              setSa(text);
              setMsg(`تم تحميل الملف: ${f.name}`);
            }}
          />
        </label>
        <textarea
          className="mt-2 h-32 w-full rounded-lg border border-slate-300 p-2 font-mono text-[11px] leading-relaxed"
          placeholder={'{\n  "type": "service_account",\n  "project_id": "my-curriculum",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n...",\n  "client_email": "firebase-adminsdk-xxxx@my-curriculum.iam.gserviceaccount.com",\n  ...\n}'}
          value={sa}
          onChange={(e) => setSa(e.target.value)}
          dir="ltr"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={test}
            disabled={busy !== null || (!sa.trim() && !initial.firestoreConfigured)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {busy === "test" ? "جارٍ الاختبار…" : "🔌 اختبار الاتصال"}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy !== null}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {busy === "save" ? "جارٍ الحفظ…" : "💾 حفظ وتفعيل"}
          </button>
          {msg ? <span className="text-xs text-slate-600">{msg}</span> : null}
        </div>
      </div>

      {/* Gemini AI config */}
      <div className="mt-5 rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">🤖 الذكاء الاصطناعي (Gemini)</p>
          <Badge tone={initial.aiMode === "live" ? "green" : "amber"}>
            {initial.aiMode === "live" ? "مباشر" : "Mock (غير مُفعّل)"}
          </Badge>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          أدخل مفتاح Gemini API لتفعيل الإثراء الدلالي وتوليد المتجهات (
          <code>gemini-embedding-2</code> · 1536) بشكل حقيقي بدلاً من المحاكاة.
        </p>
        {initial.geminiKeySet ? (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">
            ✓ مفتاح مُفعّل: <code>{initial.geminiKeyPreview}</code>
            <span className="text-slate-400"> — اترك الحقل فارغاً للإبقاء عليه.</span>
          </p>
        ) : (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-700">
            لا يوجد مفتاح — احصل عليه من{" "}
            <a className="underline" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">
              Google AI Studio
            </a>{" "}
            (مجاني).
          </p>
        )}
        <label className="mt-2 block">
          <span className="mb-1 block text-xs font-medium text-slate-600">مفتاح Gemini API</span>
          <input
            type="password"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
            placeholder="AIza…"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            dir="ltr"
            autoComplete="off"
          />
        </label>
        <label className="mt-2 block">
          <span className="mb-1 block text-xs font-medium text-slate-600">نموذج الإثراء (LLM)</span>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
            value={llmModel}
            onChange={(e) => setLlmModel(e.target.value)}
            dir="ltr"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={testGemini}
            disabled={busy !== null || (!geminiKey.trim() && !initial.geminiKeySet)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {busy === "testGemini" ? "جارٍ الاختبار…" : "🧪 اختبار التضمين"}
          </button>
        </div>

        {diag ? (
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-700">نتيجة التشخيص:</p>
            <ul className="mt-1 space-y-0.5">
              <li>🔑 المفتاح صالح: {diag.keyValid ? "نعم" : "لا"}</li>
              <li>📦 النماذج المتاحة للمفتاح: {diag.modelsCount}</li>
              <li>
                ✅ gemini-embedding-2 متاح:{" "}
                {diag.embedding2Available ? "نعم" : "لا"}
              </li>
              <li>📐 بُعد المتجه المُعاد: {diag.embeddingDims ?? "—"}</li>
            </ul>
            {diag.embeddingModels.length > 0 ? (
              <p className="mt-1">
                نماذج التضمين المتاحة:{" "}
                <code className="text-[10px]">{diag.embeddingModels.join(" · ")}</code>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function BackendOption({
  active,
  recommended,
  onClick,
  icon,
  title,
  desc,
  tag,
  tagTone,
}: {
  active: boolean;
  recommended?: boolean;
  onClick: () => void;
  icon: string;
  title: string;
  desc: string;
  tag: string;
  tagTone: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative rounded-xl border p-4 text-right transition ${active ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-200 bg-white hover:border-slate-300"
        }`}
    >
      {recommended ? (
        <span className="absolute left-3 top-3 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
          افتراضي
        </span>
      ) : null}
      <p className="flex items-center gap-2 text-lg font-bold text-slate-800">
        <span>{icon}</span> {title}
      </p>
      <p className="mt-1 text-xs text-slate-500">{desc}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className={active ? "text-blue-600" : "text-slate-300"}>{active ? "◉ مُختار" : "○"}</span>
        <Badge tone={tagTone}>{tag}</Badge>
      </div>
    </button>
  );
}
