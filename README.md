# استوديو معالجة المناهج — Curriculum Processing Studio

أداة إدارية داخلية لقراءة ملفات مناهج بصيغة **Markdown**، تحليلها هيكلياً بالذكاء الاصطناعي، التحقق من جودتها، ثم حفظها **جاهزة للإنتاج** (Firestore) لتُستهلك لاحقاً من تطبيق أندرويد منفصل عبر نظام **RAG هجين**.

> لا يحتوي التطبيق على أي واجهة دردشة أو طالب — فقط أدوات إدارية للمعالجة والمراجعة والنشر.

---

## المكدس التقني

| الطبقة | التقنية |
|---|---|
| الواجهة/الخادم | Next.js (App Router) + TypeScript |
| قاعدة البيانات | **SQLite للتطوير المحلي** · **PostgreSQL للإنتاج** (Drizzle ORM) |
| التخزين الإنتاجي (RAG) | Firebase Admin SDK → Firestore + Vector Search |
| تحليل Markdown | `unified` / `remark-parse` / `mdast` |
| النموذج اللغوي | Gemini API (الإثراء الدلالي) |
| التضمين | **`gemini-embedding-2`** · `output_dimensionality=1536` · `RETRIEVAL_DOCUMENT` |
| التحقق | Zod (مخططات صارمة لكل عقدة/مقطع) |

---

## البدء السريع

### 1) التطوير المحلي (SQLite — صفر إعدادات)

افتراضياً يعمل التطبيق على ملف SQLite محلي دون أي إعداد:

```bash
npm install
npm run dev          # ينشئ local.db تلقائياً عند أول تشغيل
```

افتح المتصفح على المنفذ الافتراضي، واضغط **«تحميل بيانات تجريبية»** في لوحة التحكم لمعالجة كتاب الرياضيات النموذجي، أو ارفع ملف `.md` من صفحة **الرفع**.

### 2) الإنتاج (PostgreSQL)

```bash
DATABASE_DIALECT=postgres \
DATABASE_URL=postgresql://user:pass@host:5432/app_db \
npm run build && npm start
```

ثم اطبّق مخطط الإنتاج:

```bash
npx drizzle-kit push   # يستخدم schema.pg.ts
```

---

## متغيرات البيئة

| المتغيّر | الضرورة | الوصف |
|---|---|---|
| `DATABASE_DIALECT` | اختياري | `sqlite` (افتراضي محلي) أو `postgres`. عند غيابه: يُكتشف من `DATABASE_URL`. |
| `SQLITE_URL` | اختياري | مسار ملف SQLite (افتراضي `file:./local.db`) |
| `DATABASE_URL` | إنتاج | رابط PostgreSQL (يُستخدم فقط في لهجة postgres) |
| `GEMINI_API_KEY` | اختياري | إن غاب، يعمل خط الأنابيب بـ mock حتمي. إن وُجد، يستخدم Gemini الحي. |
| `GEMINI_LLM_MODEL` | اختياري | نموذج الإثراء (افتراضي `gemini-2.5-flash`) |
| `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` | إنتاج Firestore | بيانات حساب الخدمة. إن غابت، يُستخدم المخزن العلائقي. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | بديل | ملف حساب الخدمة كاملاً كـ JSON |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | اختياري | تفعيل بوابة الدخول (القسم 9). عند غيابها التطبيق مفتوح محلياً. |
| `DEFAULT_REVIEWER_ID` | اختياري | مُعرّف المراجع الافتراضي في سجل التدقيق |

> **ثوابت التضمين** (`EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS=1536`, `task types`, `SCHEMA_VERSION="v1"`) مُعرَّفة في مكان واحد فقط: [`src/config/embedding.config.ts`](src/config/embedding.config.ts). لا تُكرَّر في أي مكان.

---

## خط أنابيب المعالجة (5 مراحل مستقلة)

```
Markdown ─→ (أ) تفكيك ─→ (ب) إثراء ─→ (ج) بناء ─→ (د) تضمين ─→ (هـ) تحقق ─→ حفظ ─→ Firestore
            remark/mdast   LLM        شجرة+مقاطع   gemini-embedding-2   Zod         (Batched)
            (مجاني)        تصنيف                  dim=1536             صارم
```

- **أ) التفكيك**: Parser مجاني يبني شجرة H1–H4 بأرقام الأسطر (صفر تكلفة API).
- **ب) الإثراء**: LLM يصنّف نوع العقدة، يستخرج رقم الصفحة، ويكتب ملخصاً سياقياً + keywords.
- **ج) البناء**: شجرة هيكلية + مقاطع استرجاع (300–500 توكن، تداخل 12%) — مع **تقسيم تلقائي** عند تجاوز حد 1MB.
- **د) التضمين**: `gemini-embedding-2` لكل مقطع على حدة، مع batching + exponential backoff.
- **هـ) التحقق**: Zod + فحص البُعد (1536) + العقد اليتيمة + تسلسل الصفحات + تكرار `contentHash`.

كل مرحلة قابلة لإعادة التشغيل منفردة عند الفشل.

---

## واجهات الإدارة

- `/` — لوحة التحكم والمراقبة (إحصاءات، حالة الكتب، سجل المهام).
- `/upload` — رفع Markdown مع تقدم خمس مراحل + اكتشاف الكتاب الموجود (bump/incremental).
- `/books` — قائمة الكتب بالفلترة حسب الحالة + حذف.
- `/books/[id]` — المراجعة البشرية: شجرة قابلة للتحرير، مقارنة قبل/بعد، نشر، إعادة تضمين، اختبار جودة 50 سؤالاً.
- `/architecture` — توثيق المعمارية والتسليمات الهندسية.

## واجهات Worker / Cron (Queue-based)

| المسار | الغرض |
|---|---|
| `POST /api/jobs/drift` | منع الانجراف الصامت (Section 8.D) — يُعلِّم المقاطع المنحرفة تلقائياً. |
| `POST /api/jobs/reembed` | إعادة تضمين المعلّقة فقط (Section 8.C) — `{ "bookId": "..." }`. |
| `POST /api/jobs/retention` | تنظيف الإصدارات غير النشطة بعد 30 يوماً (Section 6). |
| `GET  /api/schema-migration` | خطة ترحيل المخطط (Section 8.B). |
| `POST /api/qa/[id]` / `GET` | توليد وتقييم 50 سؤالاً مرجعياً (التسليم 8). |

---

## استراتيجية إعادة الفهرسة (Section 8)

- **(أ) جزئية**: مقارنة `contentHash` قبل أي API — إعادة تضمين المتغيّر فقط ونسخ ثوابت (تكلفة صفر).
- **(ب) ترحيل كامل**: مجموعة منفصلة `retrievalChunks_v2` عبر Worker، مع إبقاء v1 نشطة.
- **(ج) مؤجّلة**: العقد المعدّلة يدوياً (`needsReEmbedding=true`) تُعاد دفعةً واحدة.
- **(د) منع الانجراف**: cron يكتشف المقاطع بلا متجه/إصدار خاطئ ويُدرجها في القائمة.

---

## الأمان (Section 9)

- كل الكتابة تمر عبر Server Actions/Admin SDK فقط — لا صلاحيات كتابة من المتصفح.
- مفاتيح Gemini و Firebase تبقى خادمية.
- بوابة دخول اختيارية عبر `ADMIN_PASSWORD` (middleware + كوكي httpOnly).
