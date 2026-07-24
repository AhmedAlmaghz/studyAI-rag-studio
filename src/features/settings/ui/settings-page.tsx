import {
  describeSettings,
  getActiveBackend,
  getResolvedServiceAccount,
  getGeminiKeyMasked,
} from "@/features/settings/domain/settings.service";
import { isFirestoreConfigured, hasServiceAccountFile, FIREBASE_ACCOUNT_FILE } from "@/shared/ai/firebase";
import { IS_SQLITE } from "@/shared/db/dialect";
import { aiMode, AI_INFO } from "@/shared/ai/ai";
import { getLlmModel } from "@/shared/ai/ai-config";
import SettingsForm from "./settings-form";
import { Card, SectionTitle, Badge } from "@/shared/ui/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const desc = await describeSettings();
  const sa = getResolvedServiceAccount();
  const ai = aiMode();
  const hasFile = hasServiceAccountFile();
  const gemini = getGeminiKeyMasked();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">الإعدادات والتخزين</h1>
        <p className="mt-1 text-sm text-slate-500">
          اختر قاعدة البيانات التي تريد العمل عليها. الافتراضي هو <b>Firebase (Firestore)</b> — اربطه
          مباشرة من هنا بلصق بيانات حساب الخدمة.
        </p>
      </header>

      <SettingsForm
        initial={{
          activeBackend: getActiveBackend(),
          sqlDialect: IS_SQLITE ? "sqlite" : "postgres",
          firestoreConfigured: isFirestoreConfigured(),
          firestoreProjectId: sa?.projectId ?? null,
          fromEnv: desc.hasEnvFirebase,
          aiMode: ai,
          geminiKeySet: gemini.set,
          geminiKeyPreview: gemini.preview,
          geminiLlmModel: getLlmModel(),
        }}
      />

      <Card>
        <SectionTitle sub="ما تحتاجه لتفعيل Firebase (Firestore) — الخيار الافتراضي">
          ما هو المطلوب لاستخدام Firebase؟
        </SectionTitle>
        <ol className="list-decimal space-y-2 pr-5 text-sm text-slate-700">
          <li>
            افتح <a className="text-blue-600 underline" href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Firebase Console</a> وأنشئ مشروعاً (أو اختر مشروعاً موجوداً).
          </li>
          <li>
            من إعدادات المشروع ← <b>Service accounts</b> ← اضغط <b>Generate new private key</b>، ثم نزّل ملف JSON.
          </li>
          <li>
            <b>الطريقة الأسهل (ملف):</b> ارفع الملف من الحقل بالأعلى، أو ضعه باسم{" "}
            <code className="rounded bg-slate-100 px-1">firebase-service-account.json</code> في جذر المشروع —
            سيقرأ التطبيق كل الإعدادات منه تلقائياً.
          </li>
          <li>
            أو انسخ محتوى الملف والصقه في حقل «حساب الخدمة»، ثم اضغط <b>اختبار الاتصال</b> و<b>حفظ وتفعيل</b>.
          </li>
        </ol>
        {hasFile ? (
          <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            ✓ تم اكتشاف ملف حساب الخدمة وقراءة الإعدادات منه:
            <code className="mr-1 rounded bg-white px-1">{FIREBASE_ACCOUNT_FILE}</code>
          </div>
        ) : null}
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <p className="font-bold">📌 فهرس بحث المتجهات (Vector Search) — مطلوب مرة واحدة فقط</p>
          <p className="mt-1">
            ليعمل البحث الدلالي على المقاطع، أنشئ فهرس Vector Search يدوياً في Firebase Console ←
            Firestore ← <b>Indexes</b> ← <b>Vector</b>:
          </p>
          <ul className="mt-1 list-disc pr-4 space-y-0.5">
            <li>Collection: <code>retrievalChunks</code></li>
            <li>Vector field: <code>embedding</code> · Dimension: <b>1536</b> · Distance: <b>COSINE</b></li>
          </ul>
          <p className="mt-1 text-slate-500">
            ملاحظة: التصفية والترتيب يتمان في الذاكرة، فلا حاجة لأي فهارس مركبة (composite) إضافية.
          </p>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-700">ملاحظات أمان:</p>
          <ul className="mt-1 list-disc pr-4 space-y-1">
            <li>تُحفظ بيانات الاعتماد في جدول الإعدادات محلياً (للاستوديو الإداري). للإنتاج يُفضّل متغيرات البيئة <code>FIREBASE_SERVICE_ACCOUNT_JSON</code>.</li>
            <li>لا تُكشَف بيانات الاعتماد للمتصفح إطلاقاً — كل العمليات تتم عبر Firebase Admin SDK في الخادم.</li>
            <li>تأكّد أن Firestore Security Rules للإنتاج تمنع الكتابة المباشرة من العملاء (الكتابة فقط عبر هذا الاستوديو/الخادم).</li>
          </ul>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge tone="violet">gemini-embedding-2 · 1536 · RETRIEVAL_DOCUMENT · v1</Badge>
          <Badge tone={ai === "live" ? "green" : "amber"}>
            الذكاء الاصطناعي: {ai === "live" ? "Gemini مباشر" : "Mock (ضبط GEMINI_API_KEY للتفعيل)"}
          </Badge>
          <Badge tone="slate">LLM: {AI_INFO.llmModel}</Badge>
          {ai === "live" ? <Badge tone="green">المتجهات الحية: gemini-embedding-2 · 1536</Badge> : null}
        </div>
      </Card>
    </div>
  );
}
