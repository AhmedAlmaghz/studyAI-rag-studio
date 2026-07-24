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

---

## تعليمات الإعداد بالتفصيل

### الإعداد للتطوير المحلي (SQLite — صفر إعدادات)

التطوير المحلي لا يتطلب أي إعداد لقاعدة البيانات — يعمل على ملف SQLite محلي تلقائياً:

```bash
# 1) تثبيت الاعتماديات
npm install

# 2) تشغيل وضع التطوير (ينشئ local.db تلقائياً عند أول تشغيل)
npm run dev
```

لا حاجة لأي متغيرات بيئة إجبارية. عند غياب `GEMINI_API_KEY` يعمل خط الأنابيب في وضع mock حتمي (محتوى نائب)، وعند غياب بيانات Firebase يُستخدم المخزن العلائقي (SQLite) افتراضياً.

### الإعداد للإنتاج (PostgreSQL)

للإنتاج يُوصى باستخدام PostgreSQL عبر Drizzle ORM:

```bash
# 1) ضبط متغيرات البيئة
export DATABASE_DIALECT=postgres
export DATABASE_URL=postgresql://user:pass@host:5432/app_db
export GEMINI_API_KEY=your-gemini-key

# 2) تثبيت الاعتماديات والبناء
npm install
npm run build

# 3) تطبيق مخطط الإنتاج (يستخدم src/db/schema.pg.ts)
npx drizzle-kit push

# 4) تشغيل الخادم
npm start
```

> ملاحظة: `drizzle.config.json` مضبوط مسبقاً على لهجة `postgresql` مع مخطط `./src/db/schema.pg.ts`. عدّل `dbCredentials.url` فيه ليتطابق مع `DATABASE_URL` الخاص بك عند تشغيل أوامر `drizzle-kit` محلياً.

### الإعداد لـ Firestore (Firebase)

لتفعيل التخزين الإنتاجي على Firestore + Vector Search:

1. أنشئ مشروعاً على [Firebase Console](https://console.firebase.google.com/) وفعّل Firestore.
2. من **Project Settings → Service accounts**، نزّل ملف حساب الخدمة بصيغة JSON.
3. اختر إحدى طريقتي توفير بيانات الاعتماد (انظر [`src/lib/firebase.ts`](src/lib/firebase.ts) لترتيب الحل):
   - **ملف على القرص**: ضع الملف في مسار `FIREBASE_SERVICE_ACCOUNT_FILE` (افتراضي `./firebase-service-account.json`).
   - **متغير بيئة**: ضع محتوى JSON كاملاً في `FIREBASE_SERVICE_ACCOUNT_JSON`.
   - أو متغيرات منفصلة: `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`.
4. فعّل Vector Search وأنشئ الفهارس المطلوبة (راجع [`firestore.vector-indexes.md`](firestore.vector-indexes.md) و [`firestore.indexes.json`](firestore.indexes.json)).

```bash
# مثال على متغيرات البيئة
FIREBASE_SERVICE_ACCOUNT_FILE=firebase-service-account.json
# أو:
FIREBASE_SERVICE_ACCOUNT_JSON={"projectId":"...","clientEmail":"...","privateKey":"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"}
```

> عند غياب جميع بيانات اعتماد Firebase، يتحول التطبيق تلقائياً إلى المخزن العلائقي (SQLite/PostgreSQL) دون تعطل.

---

## تشغيل الترحيلات (Migrations)

يستخدم المشروع Drizzle Kit لإدارة مخطط قاعدة البيانات. ملف الإعداد هو [`drizzle.config.json`](drizzle.config.json).

```bash
# تطبيق المخطط مباشرةً على قاعدة البيانات (يستخدم schema.pg.ts)
npx drizzle-kit push

# أو توليد ملفات ترحيل ثم تطبيقها
npx drizzle-kit generate
npx drizzle-kit migrate
```

> للتطوير المحلي على SQLite لا حاجة لخطوة ترحيل يدوية — يُنشأ المخطط تلقائياً عند أول تشغيل عبر [`src/db/sqlite-init.ts`](src/db/sqlite-init.ts).

---

## بذر بيانات تجريبية (Seed)

يوفر التطبيق نقطة نهاية لبذر بيانات نموذجية لتجربة المسارات بسرعة:

```bash
# استدعاء نقطة النهاية (تنشئ كتاباً نموذجياً ومعالجته)
curl -X POST http://localhost:3000/api/seed
```

كما تتوفر ملفات Markdown و JSON نموذجية في [`public/samples/`](public/samples/) لرفعها يدوياً من صفحة **الرفع**:

- [`public/samples/math-g6-u1.md`](public/samples/math-g6-u1.md) — منهج رياضيات الصف السادس.
- [`public/samples/physics_g12_u1.md`](public/samples/physics_g12_u1.md) — منهج فيزياء الصف الثاني عشر.
- [`public/samples/questions_physics_2024.json`](public/samples/questions_physics_2024.json) — بنك أسئلة فيزياء.

---

## ملاحظات النشر (Deployment)

### Vercel

```bash
# أمر البناء الافتراضي
npm run build
# أمر التشغيل
npm start
```

- أضف متغيرات البيئة (`DATABASE_DIALECT`, `DATABASE_URL`, `GEMINI_API_KEY`, بيانات Firebase) من لوحة Vercel → **Project Settings → Environment Variables**.
- بما أن التطبيق يستخدم `output: "standalone"` في [`next.config.ts`](next.config.ts)، يمكن لـ Vercel استخدام البناء المستقل تلقائياً.

### Google Cloud Run

- استخدم `output: "standalone"` لبناء صورة Docker مستقلة (راجع [`next.config.ts`](next.config.ts)).
- مثال على أمر البناء: `npm run build`، ثم انسخ مجلد `.next/standalone` و `.next/static` إلى الصورة.
- مرّر متغيرات البيئة عبر `--set-env-vars` أو Secret Manager.
- تأكد من تطبيق ترحيلات Drizzle قبل تشغيل الحاوية: `npx drizzle-kit push`.

### Firebase

- إن كان التطبيق يُستضاف على Firebase Hosting مع Cloud Functions، استخدم Firebase Admin SDK للوصول إلى Firestore (ببيانات الاعتماد الافتراضية للتطبيق).
- أضف متغيرات البيئة عبر `firebase functions:config` أو ملف `.runtimeconfig.json`.
- فعّل Vector Search وأنشئ الفهارس وفقاً لـ [`firestore.vector-indexes.md`](firestore.vector-indexes.md).

---

## أوامر npm المتاحة

| الأمر | الوصف |
|---|---|
| `npm run dev` | تشغيل خادم التطوير (Next.js dev server) على المنفذ الافتراضي. |
| `npm run build` | بناء نسخة الإنتاج من التطبيق. |
| `npm start` | تشغيل خادم الإنتاج بعد البناء. |
| `npm run lint` | فحص الكود عبر ESLint (يستخدم [`eslint.config.mjs`](eslint.config.mjs)). |
| `npm run typecheck` | فحص أنواع TypeScript دون إصدار ملفات (`tsc --noEmit`). |
