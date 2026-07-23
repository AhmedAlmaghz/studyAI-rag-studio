import { Card, SectionTitle, Badge } from "@/components/ui";
import { VECTOR_INDEX_CONFIG, EMBEDDING_DIMENSIONS } from "@/config/embedding.config";

export const dynamic = "force-dynamic";

export default function ArchitecturePage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">المعمارية والتسليمات الهندسية</h1>
        <p className="mt-1 text-sm text-slate-500">
          قرارات التصميم الرئيسية لخط الأنابيب والتضمين وإعادة الفهرسة، مع المبررات.
        </p>
      </header>

      {/* Deliverable #1 — Pipeline diagram */}
      <Card>
        <SectionTitle sub="التسليم 1 — مخطط خط الأنابيب">خط أنابيب المعالجة (5 مراحل مستقلة)</SectionTitle>
        <PipelineDiagram />
        <div className="mt-4 grid gap-2 text-sm md:grid-cols-2">
          <StageNote letter="أ" name="التفكيك الأولي" why="Parser مجاني (remark/mdast) يبني شجرة H1–H4 بأرقام الأسطر قبل أي API — يوفّر الرصيد ويمنع LLM من إعادة اكتشاف الهيكل." />
          <StageNote letter="ب" name="الإثراء الدلالي" why="LLM يصنّف العقدة (تمرين/نشاط/تعريف…)، يستخرج رقم الصفحة، ويكتب ملخصًا سياقيًا يرفع جودة الاسترجاع." />
          <StageNote letter="ج" name="بناء التمثيلين" why="شجرة هيكلية + مقاطع استرجاع متوازية من نفس المخرجات لتجنب التضارب." />
          <StageNote letter="د" name="توليد المتجهات" why="gemini-embedding-2 · dim=1536 · RETRIEVAL_DOCUMENT مع batching وexponential backoff." />
          <StageNote letter="هـ" name="التحقق الصارم" why="Zod + فحص البُعد + العقد اليتيمة + تسلسل الصفحات + تكرار المحتوى. أي فشل = تعليق للمراجعة." />
        </div>
      </Card>

      {/* Deliverable #4 — Firestore structure */}
      <Card>
        <SectionTitle sub="التسليم 4 — بنية Collections/Documents">تصميم تخزين جاهز للإنتاج</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
                <th className="py-2 font-medium">المسار</th>
                <th className="py-2 font-medium">الغرض</th>
                <th className="py-2 font-medium">المبرر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <Row path="books/{bookId}" purpose="ميتاداتا الكتاب + stats + findings" why="قراءة سريعة لحالة الكتاب في قائمة المراقبة." />
              <Row path="books/{id}/nodes/{nodeId}" purpose="الشجرة الهيكلية (path كامل)" why="path مثل sa/g6/math/u1/l2 يتيح فلترة أندرويد جزئية رخيصة." />
              <Row path="retrievalChunks/{chunkId}" purpose="مجموعة مسطّحة: Vector + fullText + ميتاداتا" why="بحث المتجهات + Full-Text على نفس المستند مع pre-filtering قبل المتجهات." />
              <Row path="bookVersions/{id}/versions/{v}" purpose="إدارة الإصدارات (isActive)" why="عزل الإصدارات + الاحتفاظ بالقديم ≥30 يومًا لاستمرار عمل الطلاب." />
            </tbody>
          </table>
        </div>
        <div className="mt-3 rounded-lg bg-slate-900 p-3 font-mono text-xs text-emerald-300">
          Vector field: "embedding" · dimension = {VECTOR_INDEX_CONFIG.dimension} · {VECTOR_INDEX_CONFIG.distanceMeasure} · collectionGroup = retrievalChunks
        </div>
      </Card>

      {/* Deliverable #6 — Re-embedding worker */}
      <Card>
        <SectionTitle sub="التسليم 6 — Worker مستقل">إعادة الفهرسة (Queue-based) لتفادي Timeout</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2">
          <Strategy
            tag="8-أ"
            title="إعادة جزئية عند تغيّر المحتوى"
            points={[
              "مقارنة contentHash لكل مقطع قبل أي استدعاء API.",
              "إعادة تضمين المتغيّر فقط، ونسخ متجهات الثابت (تكلفة API صفر).",
              "ملخص قبل النشر: X متغيّر / Y ثابت + التكلفة التقديرية.",
            ]}
          />
          <Strategy
            tag="8-ب"
            title="إعادة كاملة عند تغيير النموذج/الأبعاد"
            points={[
              "مجموعة منفصلة retrievalChunks_v2 + فهرس Vector جديد.",
              "Worker منفصل (Cloud Task/Queue) — ليس ضمن طلب HTTP واحد.",
              "إبقاء v1 نشطة حتى اجتياز اختبارات أندرويد على v2.",
            ]}
          />
          <Strategy
            tag="8-ج"
            title="إعادة مؤجلة للتعديل اليدوي"
            points={[
              "العقد المعدّلة يدويًا تُعلَّم needsReEmbedding=true.",
              "زر «إعادة تضمين المعلّقة» يجمعها دفعة واحدة بدل إعادة الكتاب.",
            ]}
          />
          <Strategy
            tag="8-د"
            title="منع الانجراف الصامت"
            points={[
              "Cron/job يكتشف المقاطع بلا متجه أو بإصدار مختلف.",
              "/api/jobs/drift يدرجها تلقائيًا في قائمة إعادة التضمين.",
            ]}
          />
        </div>
      </Card>

      {/* Deliverable #7 — Error handling */}
      <Card>
        <SectionTitle sub="التسليم 7 — معالجة الأخطاء">Exponential Backoff لكل مرحلة</SectionTitle>
        <ul className="space-y-2 text-sm text-slate-600">
          <li>• <b>withRetry</b>: baseDelay × 2^(attempt-1) مع full jitter، حتى 4 محاولات.</li>
          <li>• <b>isTransient</b>: يعيد المحاولة على 429/503/500/timeout/ECONNRESET فقط.</li>
          <li>• <b>mapWithConcurrency</b>: تضمين متوازي محدود (5) لاحترام rate limits.</li>
          <li>• <b>المراحل المستقلة</b>: فشل أي مرحلة يُسجَّل في stageResults ولا يفسد البقية؛ يمكن إعادة تشغيلها منفردة.</li>
          <li>• <b>التحقق قبل الحفظ</b>: أي عقدة/مقطع يفشل Zod يوقف النشر التلقائي ويعلّق للمراجعة.</li>
        </ul>
      </Card>

      {/* Deliverable #8 — QA plan */}
      <Card>
        <SectionTitle sub="التسليم 8 — خطة اختبار الجودة">50 سؤالًا مرجعيًا لكل كتاب</SectionTitle>
        <ul className="space-y-2 text-sm text-slate-600">
          <li>• لكل كتاب: 50 سؤالًا مرجعيًا مع expectedPath (المسار المتوقع للإجابة).</li>
          <li>• تُولّد متجهات الأسئلة بـ <Badge tone="violet">RETRIEVAL_QUERY</Badge> (نفس نموذج وقت الاستعلام).</li>
          <li>• يُحسب top-k ثم يُقاس hit-rate@5 و MRT ضد expectedPath للتحقق من دقة الهيكلة.</li>
          <li>• مخزّنة في جدول reference_questions لإعادة التشغيل بعد أي ترقية.</li>
        </ul>
      </Card>

      <Card>
        <SectionTitle sub="التسليم 2 — المرجع الوحيد">ثوابت التضمين (embedding.config.ts)</SectionTitle>
        <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
          <Const k="EMBEDDING_MODEL" v="gemini-embedding-2" />
          <Const k="EMBEDDING_DIMENSIONS" v={String(EMBEDDING_DIMENSIONS)} />
          <Const k="TASK_INGESTION" v="RETRIEVAL_DOCUMENT" />
          <Const k="TASK_QUERY" v="RETRIEVAL_QUERY" />
          <Const k="SCHEMA_VERSION" v="v1" />
          <Const k="DISTANCE" v="COSINE" />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          تحذير معماري: أي تغيير لـ output_dimensionality يعني إعادة توليد متجهات كامل المحتوى. لذا 1536 نهائية ومرتبطة بـ Schema Version = "v1".
        </p>
      </Card>
    </div>
  );
}

function PipelineDiagram() {
  const stages = [
    { n: "أ", t: "تفكيك", c: "bg-slate-700" },
    { n: "ب", t: "إثراء", c: "bg-indigo-700" },
    { n: "ج", t: "بناء", c: "bg-blue-700" },
    { n: "د", t: "تضمين", c: "bg-violet-700" },
    { n: "هـ", t: "تحقق", c: "bg-emerald-700" },
    { n: "⬇", t: "حفظ", c: "bg-slate-900" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium">📄 Markdown</span>
      <span className="text-slate-300">←</span>
      {stages.map((s) => (
        <span key={s.t} className={`rounded-lg px-3 py-2 text-xs font-medium text-white ${s.c}`}>
          {s.n} {s.t}
        </span>
      ))}
      <span className="text-slate-300">←</span>
      <span className="rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
        🔥 Firestore (production)
      </span>
    </div>
  );
}

function StageNote({ letter, name, why }: { letter: string; name: string; why: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-sm font-semibold text-slate-800">{letter}) {name}</p>
      <p className="mt-0.5 text-xs text-slate-500">{why}</p>
    </div>
  );
}

function Row({ path, purpose, why }: { path: string; purpose: string; why: string }) {
  return (
    <tr>
      <td className="py-2 font-mono text-xs text-blue-700">{path}</td>
      <td className="py-2 text-slate-700">{purpose}</td>
      <td className="py-2 text-xs text-slate-500">{why}</td>
    </tr>
  );
}

function Strategy({ tag, title, points }: { tag: string; title: string; points: string[] }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-1.5 flex items-center gap-2">
        <Badge tone="violet">{tag}</Badge>
        <p className="text-sm font-semibold text-slate-800">{title}</p>
      </div>
      <ul className="space-y-1 text-xs text-slate-500">
        {points.map((p, i) => (
          <li key={i}>• {p}</li>
        ))}
      </ul>
    </div>
  );
}

function Const({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="font-mono text-[11px] text-slate-400">{k}</p>
      <p className="font-mono text-sm font-bold text-slate-800">{v}</p>
    </div>
  );
}
