# دليل البدء السريع — Quick Start

> دليل عملي للمطور الجديد: تشغيل المشروع، إعداد البيئة، الفحص، وأمثلة جاهزة للنسخ.
>
> A hands-on guide for new developers: run the project, configure the environment, verify, and copy-paste examples.

> للمعمارية الكاملة: [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) • للهيكل: [`docs/STRUCTURE.md`](STRUCTURE.md) • لإضافة ميزة: [`docs/ADDING_A_FEATURE.md`](ADDING_A_FEATURE.md)

---

## 1. المتطلبات (Prerequisites)

| الأداة / Tool | الإصدار / Version | التحقق / Verify |
|---|---|---|
| **Node.js** | ≥ 20.x | `node -v` |
| **npm** | ≥ 10.x (يأتي مع Node) | `npm -v` |
| **Git** | recent | `git --version` |
| **SQLite CLI** (اختياري) | للتطوير | `sqlite3 --version` |

> للتشغيل في الإنتاج ستحتاج أيضاً: **PostgreSQL 14+** و **حساب Firebase** مع Service Account.

---

## 2. التشغيل في 5 دقائق (5-Minute Setup)

```bash
# 1) استنساخ + تثبيت
git clone <repo-url> curriculum-processing-rag-studio
cd curriculum-processing-rag-studio
npm install

# 2) (اختياري) نسخ env — التطبيق يعمل بدونه على SQLite
cp .env.example .env.local

# 3) تشغيل التطوير
npm run dev
# → افتح http://localhost:3000
```

> **بدون إعداد وبدون إنترنت:** التطبيق يعمل بـ SQLite + AI mock. اضغط **«تحميل بيانات تجريبية»** في لوحة التحكم لتحميل كتاب الرياضيات النموذجي.

---

## 3. إعداد البيئة (Environment)

### 3.1 متغيرات أساسية

انسخ [`.env.example`](.env.example) إلى `.env.local` وعدّل ما تحتاج:

```bash
# ── المصادقة (اختياري — إن تُركت فارغة، التطبيق مفتوح) ─────────────
ADMIN_PASSWORD=change-me

# ── Gemini AI (اختياري — mock mode إن غابت) ──────────────────────────
GEMINI_API_KEY=sk-...
GEMINI_LLM_MODEL=gemini-2.5-flash

# ── Firebase / Firestore (اختياري — يلزم للإنتاج) ────────────────────
# الخيار 1: ملف JSON على القرص
FIREBASE_SERVICE_ACCOUNT_FILE=./firebase-service-account.json
# الخيار 2: متغيرات مفردة
# FIREBASE_PROJECT_ID=...
# FIREBASE_CLIENT_EMAIL=...
# FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."

# ── PostgreSQL (اختياري — افتراضي SQLite) ────────────────────────────
# DATABASE_URL=postgresql://user:pass@localhost:5432/app_db

# ── Feature Flags (افتراضياً كلها enabled) ───────────────────────────
# FEATURE_INGESTION=enabled
# FEATURE_CURRICULUM=enabled
# FEATURE_QUESTION_BANK=enabled
# FEATURE_REVIEW=enabled
# FEATURE_QA=enabled
# FEATURE_SEARCH=enabled
# FEATURE_SETTINGS=enabled
# FEATURE_AUTH=enabled
# FEATURE_STORAGE=enabled
```

### 3.2 أين تذهب هذه المتغيرات؟

| المتغير / Var | يُقرأ في / Read at |
|---|---|
| `ADMIN_PASSWORD` | [`src/core/config/env.ts`](src/core/config/env.ts) + [`src/middleware.ts`](src/middleware.ts) |
| `GEMINI_API_KEY` | [`src/shared/ai/ai-config.ts`](src/shared/ai/ai-config.ts) |
| `FIREBASE_*` | [`src/shared/ai/firebase.ts`](src/shared/ai/firebase.ts) |
| `DATABASE_URL` | [`src/shared/db/dialect.ts`](src/shared/db/dialect.ts) |
| `FEATURE_*` | [`src/core/feature-flags/registry.ts`](src/core/feature-flags/registry.ts) (عبر `env.ts`) |

---

## 4. الفحص والاختبار (Quality Gates)

| الأمر / Command | الوصف / Description |
|---|---|
| `npm run typecheck` | فحص أنواع TypeScript (بدون emit) |
| `npm run lint`      | ESLint |
| `npm run build`     | بناء Next.js للإنتاج |
| `npm start`         | تشغيل بناء الإنتاج (يحتاج `build` أولاً) |
| `npm run dev`       | تطوير + HMR |

### قبل كل commit

```bash
npm run typecheck && npm run lint
```

### CI يفترض

- ✅ `typecheck` يمر
- ✅ `lint` يمر
- ✅ `next build` ينجح

---

## 5. هيكل المجلدات — مختصر (Folder Cheat Sheet)

```
src/
├── core/           → بدائيات أفقية (DI, env, feature flags, types, errors)
├── shared/         → بنية تحتية مشتركة (db, storage, ai, ui, util)
├── features/       → 9 ميزات مستقلة (auth, ingestion, curriculum, …)
│   └── <name>/
│       ├── core/     (types + interface)
│       ├── data/     (repositories)
│       ├── domain/   (business logic + services)
│       ├── ui/       (React components)
│       ├── api/      (route handlers)
│       ├── manifest.ts  (Feature registration)
│       └── README.md
├── app/            → Next.js App Router رفيع
│   ├── page.tsx
│   ├── upload/  → features/ingestion/ui
│   ├── books/   → features/review/ui
│   ├── …        (كل صفحة تستورد من ميزة)
│   └── api/     → features/*/api
└── middleware.ts   → Edge auth + feature-flag gating
```

> القاعدة الذهبية: **الـ [`app/`](src/app/) رفيع**، كل المنطق في [`features/`](src/features/).

---

## 6. أين أجد كود مهمة معيّنة؟ (Where do I find…)

| مهمتي / My Task | ابدأ من / Start here |
|---|---|
| رفع ملف Markdown عبر الـ UI | [`src/features/ingestion/ui/upload-page.tsx`](src/features/ingestion/ui/upload-page.tsx) |
| تعديل خط أنابيب 5 مراحل | [`src/features/ingestion/domain/pipeline.service.ts`](src/features/ingestion/domain/pipeline.service.ts) + [`stages/`](src/features/ingestion/domain/stages/) |
| إضافة/تعديل خوارزمية بحث | [`src/features/search/domain/search.service.ts`](src/features/search/domain/search.service.ts) |
| تخصيص واجهة المراجعة | [`src/features/review/ui/book-detail-page.tsx`](src/features/review/ui/book-detail-page.tsx) |
| تشغيل مهمة drift/reembed يدوياً | [`src/features/storage-admin/api/`](src/features/storage-admin/api/) |
| تغيير بوابة الدخول | [`src/features/auth/`](src/features/auth/) + [`src/middleware.ts`](src/middleware.ts) |
| إضافة بنك أسئلة | [`src/features/question-bank/`](src/features/question-bank/) |
| تغيير منطق المناهج المبسّطة | [`src/features/curriculum/`](src/features/curriculum/) |
| إدارة مفاتيح AI | [`src/features/settings/`](src/features/settings/) |
| مخطط Drizzle (DB) | [`src/shared/db/schema.sqlite.ts`](src/shared/db/schema.sqlite.ts) أو [`schema.pg.ts`](src/shared/db/schema.pg.ts) |

---

## 7. استخدام Feature Flags

### 7.1 تفعّيل / تعطيل (Toggle)

```bash
# .env.local
FEATURE_QA=disabled         # تُحجب /api/qa/* ويلغى تسجيل IQaService
FEATURE_AUTH=maintenance    # قراءة فقط
```

### 7.2 فحص برمجي (Check in code)

```typescript
import { featureFlagRegistry } from "@/core";

if (featureFlagRegistry.isEnabled("search")) {
  // ابني زر البحث
} else {
  // اعرض placeholder
}
```

### 7.3 تبديل وقت التشغيل (Runtime override)

```typescript
import { featureFlagRegistry } from "@/core";

featureFlagRegistry.setRuntimeOverride("ingestion", "maintenance");
// لاحقاً
featureFlagRegistry.clearRuntimeOverride("ingestion");
```

> انظر [`docs/STRUCTURE.md §4`](STRUCTURE.md#4-نظام-feature-flags) للتفاصيل الكاملة.

---

## 8. استخدام DI Container

### 8.1 حل تبعية موجودة (Resolve an existing service)

```typescript
import { container, TOKENS } from "@/core";
import type { ISearchService } from "@/features/search/core/search.interface";

const search = container.resolve<ISearchService>(TOKENS.ISearchService);
const results = await search.search({ query: "الجاذبية", mode: "hybrid" });
```

### 8.2 حل آمن (Optional resolve)

```typescript
import { container, TOKENS } from "@/core";
import type { IQaService } from "@/features/qa/core/qa.interface";

const qa = container.tryResolve<IQaService>(TOKENS.IQaService);
if (qa) {
  await qa.runHarness(bookId);
} else {
  console.warn("QA feature is disabled — skipping harness");
}
```

### 8.3 تسجيل خدمة جديدة (Register a new service)

داخل [`manifest.ts`](src/core/feature-flags/manifests.ts) للميزة:

```typescript
// src/features/curriculum/manifest.ts
register: (c) => {
  c.register(TOKENS.ICurriculumService, () => {
    const repo = new CurriculumRepository();
    return new CurriculumService(repo);
  }, "singleton");   // default
}
```

> دورات الحياة المتاحة: `"singleton"` (افتراضي) · `"transient"` · `"request"`.

---

## 9. أمثلة عملية (Practical Recipes)

### 9.1 استدعاء خدمة في route handler

```typescript
// src/features/curriculum/api/upload.route.ts
import { container, TOKENS } from "@/core";
import { featureFlagRegistry } from "@/core";
import type { ICurriculumService } from "../core/curriculum.interface";

export async function POST(req: Request) {
  if (!featureFlagRegistry.isEnabled("curriculum")) {
    return new Response("Feature disabled", { status: 503 });
  }

  const { filename, markdown } = await req.json();
  const service = container.resolve<ICurriculumService>(TOKENS.ICurriculumService);
  const result = await service.save({ filename, markdown });

  return Response.json(result);
}
```

### 9.2 صفحة Next.js رفيعة

```typescript
// src/app/upload/page.tsx
import { UploadPage } from "@/features/ingestion/ui/upload-page";

export default function Page() {
  return <UploadPage />;
}
```

> لا تضع أي منطق هنا. المنطق في [`features/ingestion/ui/upload-page.tsx`](src/features/ingestion/ui/upload-page.tsx).

### 9.3 إضافة logger

```typescript
import { container, TOKENS } from "@/core";
import type { ILogger } from "@/core/logger/logger";

const log = container.resolve<ILogger>(TOKENS.ILogger);
log.info("book published", { bookId, version });
```

### 9.4 كتابة Zod schema في `core/`

```typescript
// src/features/curriculum/core/types.ts
import { z } from "zod";

export const CurriculumFrontmatterSchema = z.object({
  country: z.enum(COUNTRIES),
  grade: z.enum(GRADES),
  subject: z.enum(SUBJECTS),
  term: z.number().int().min(1).max(3),
});

export type CurriculumFrontmatter = z.infer<typeof CurriculumFrontmatterSchema>;
```

### 9.5 استخدام Result<T, E>

```typescript
import { ok, err, type Result } from "@/core/types/result";

function parseMarkdown(input: string): Result<Ast, ParseError> {
  try {
    return ok(parse(input));
  } catch (e) {
    return err(new ParseError((e as Error).message));
  }
}
```

### 9.6 قراءة من Firestore أو Postgres (شفاف)

```typescript
import { getRepository } from "@/shared/storage";

const repo = getRepository();   // يختار الـ backend حسب env
const book = await repo.findBook(bookId);
```

---

## 10. حل المشاكل (Troubleshooting)

| المشكلة / Issue | الحل / Fix |
|---|---|
| `Cannot find module '@/core'` | تأكد من وجود `tsconfig.json` فيه `paths: { "@/*": ["src/*"] }`. |
| `No registration for token ISearchService` | الميزة معطّلة. فعّلها عبر `FEATURE_SEARCH=enabled`، أو استدعِ `bootstrapContainer()`. |
| `GEMINI_API_KEY is not set` | اضبط المفتاح في `.env.local`، أو اعمل في mock mode (بدون بحث دلالي). |
| `Firestore unavailable` | تأكد من `FIREBASE_SERVICE_ACCOUNT_FILE` أو المتغيرات المفردة. التطبيق سيعود لـ SQL تلقائياً. |
| `Type errors after a pull` | `npm install` ثم `npm run typecheck`. |
| `build` يفشل مع `'use client' boundary` | ضع `"use client"` في أعلى مكون يحتاج state/effects. |

---

## 11. الخطوات التالية (Next Steps)

1. **اقرأ** [`docs/STRUCTURE.md`](STRUCTURE.md) لفهم الطبقات وقواعد الاستيراد.
2. **تصفّح** ميزة واحدة كاملة (مثلاً [`src/features/curriculum/`](src/features/curriculum/)) لتراها من الداخل.
3. **شغّل** typecheck/lint للتأكد أن بيئتك سليمة.
4. **افتح** [لوحة التحكم](http://localhost:3000) واضغط **«تحميل بيانات تجريبية»** لرؤية تدفق كامل.
5. **جرّب** تعطيل ميزة عبر `FEATURE_QA=disabled` ولاحظ كيف تختفي الواجهة والـ API.
6. **للمساهمة:** ابدأ بـ [`docs/ADDING_A_FEATURE.md`](ADDING_A_FEATURE.md).

---

مرحباً بك! ✨ Welcome aboard!
