# استوديو معالجة المناهج — Curriculum Processing RAG Studio

> **أداة إدارية داخلية** لاستقبال ملفات المناهج بصيغة Markdown، تحليلها بالذكاء الاصطناعي، التحقق من جودتها، ثم حفظها **جاهزة للإنتاج** (Firestore) لتُستهلك لاحقاً عبر نظام **RAG هجين** (Keyword + Vector + RRF).
>
> لا يحتوي التطبيق على أي واجهة دردشة أو طالب — فقط **لوحات إدارة** للمعالجة والمراجعة والنشر.

> **Internal admin studio** for ingesting Markdown curriculum files, validating them with AI, and publishing them as production-grade Firestore records that a downstream **hybrid RAG** application consumes.

---

## ✨ المعمارية الجديدة (New Architecture)

هذا المستودع يتبع نمط **Modular Monolith — Feature-Based** بدلاً من الطبقات الأفقية التقليدية. كل ميزة (`feature`) تملك طبقاتها الأربع الخاصة (`core → data → domain → ui`) ولا تتواصل إلا عبر واجهات معلنة صريحة. النتيجة: **عزل مكافئ للخدمات المصغرة** مع **بساطة تشغيلية للوحيد**.

This codebase uses a **Modular Monolith — Feature-Based** architecture. Each feature owns its own four internal layers and only talks to other features through explicitly declared interfaces. You get the **isolation of microservices** with the **operational simplicity of a monolith**.

📚 للمعمارية الكاملة: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) • للهيكل التفصيلي: [`docs/STRUCTURE.md`](docs/STRUCTURE.md)

---

## 🧱 المكدس التقني (Tech Stack)

| الطبقة / Layer | التقنية / Tech |
|---|---|
| الواجهة والخادم / Frontend & Server | **Next.js 16** (App Router) + **React 19** + **TypeScript 5.9** |
| قاعدة البيانات / Database | **SQLite** (تطوير محلي) · **PostgreSQL** (إنتاج) عبر **Drizzle ORM** |
| التخزين الإنتاجي / Production Store | **Firebase Admin SDK** → Firestore + Vector Search |
| تحليل Markdown | `unified` · `remark-parse` · `mdast-util-to-string` |
| النموذج اللغوي / LLM | **Gemini API** (`gemini-2.5-flash` افتراضياً) |
| التضمين / Embeddings | **`gemini-embedding-2`** · `output_dimensionality=1536` |
| التحقق / Validation | **Zod** (مخططات صارمة) |
| مصادقة / Auth | `firebase-admin` (optional) + Edge middleware |

---

## 🗂️ بنية المجلدات (Folder Layout)

```
src/
├── core/                # ━━ الطبقة الأساسية ━━ Cross-cutting primitives
│   ├── types/           #    Branded IDs, Result<T,E>
│   ├── errors/          #    AppError, FeatureDisabledError
│   ├── logger/          #    Structured logger
│   ├── config/          #    env (zod), embedding.config
│   ├── feature-flags/   #    registry + manifests + types
│   └── di/              #    container + tokens + lifecycle
│
├── shared/              # ━━ البنية التحتية المشتركة ━━ Shared infra adapters
│   ├── db/              #    Drizzle client + schema (sqlite/pg)
│   ├── storage/         #    Firestore / Postgres / SQLite repository
│   ├── ai/              #    Gemini client + probe
│   ├── auth/            #    Session helpers
│   ├── ui/              #    Shared UI primitives
│   └── util/            #    uuid, nowIso, markdown, ranking
│
├── features/            # ━━ 9 ميزات مستقلة ━━ 9 independent modules
│   ├── auth/            #    Identity & login gate
│   ├── ingestion/       #    5-stage pipeline (parse→enrich→build→embed→validate)
│   ├── curriculum/      #    Fast-track import of simplified curricula
│   ├── question-bank/   #    MoE-style question import & management
│   ├── review/          #    Book review, edit, publish, remediation
│   ├── qa/              #    Retrieval-quality harness (hit-rate@5, MRR)
│   ├── search/          #    Hybrid search (keyword + vector + RRF)
│   ├── settings/        #    Runtime settings + AI key probe
│   └── storage-admin/   #    Drift scan, re-embed, retention, FTS migration
│
└── app/                 # ━━ Next.js App Router (thin) ━━
    ├── page.tsx         #    Dashboard
    ├── upload/          #    → features/ingestion/ui/upload-page
    ├── books/           #    → features/review/ui
    ├── search/          #    → features/search/ui
    ├── settings/        #    → features/settings/ui
    ├── curriculum/      #    → features/curriculum/ui
    ├── question-bank/   #    → features/question-bank/ui
    ├── login/           #    → features/auth/ui
    ├── architecture/    #    In-app architecture browser
    └── api/             #    Thin handlers → features/*/api/*
```

> الـ [`app/`](src/app/) directory **رفيع جداً** — كل المنطق في الـ `features/`. المجلدات الـ `lib/` و `db/` المتبقية هي **طبقة توافق قديم** أثناء الهجرة.

---

## 🧩 قائمة الميزات (Feature Inventory)

كل ميزة تملك [`README.md`](src/features/) خاص بها، [`manifest.ts`](src/core/feature-flags/manifests.ts)، ومجلدات الطبقات الأربع.

| # | الميزة / Feature | الوصف / Description | Default | README |
|---|---|---|---|---|
| 1 | **ingestion** | استقبال Markdown + خط أنابيب من 5 مراحل → حفظ في المخزن | `enabled` | [`README`](src/features/ingestion/README.md) |
| 2 | **curriculum** | رفع سريع لمنهج مبسّط (frontmatter + lessons) | `enabled` | [`README`](src/features/curriculum/README.md) |
| 3 | **question-bank** | استيراد وإدارة بنك الأسئلة الوزارية | `enabled` | [`README`](src/features/question-bank/README.md) |
| 4 | **review** | لوحة مراجعة الكتاب + نشر + محرك إصلاح | `enabled` | [`README`](src/features/review/README.md) |
| 5 | **qa** | تقييم جودة الاسترجاع (50 سؤال/كتاب، hit-rate@5 + MRR) | `enabled` | [`README`](src/features/qa/README.md) |
| 6 | **search** | بحث هجين (keyword + semantic + RRF) | `enabled` | [`README`](src/features/search/README.md) |
| 7 | **settings** | إدارة الإعدادات، اختبار مفاتيح الـ AI، اختيار backend | `enabled` | [`README`](src/features/settings/README.md) |
| 8 | **auth** | بوابة دخول فريق المحتوى (`ADMIN_PASSWORD` فقط) | `enabled` | [`README`](src/features/auth/README.md) |
| 9 | **storage** | إدارة التخزين (drift scan, re-embed, retention, FTS migration) | `enabled` | [`README`](src/features/storage-admin/README.md) |

### الاعتماديات بين الميزات (Inter-feature DAG)

```
question-bank ─┐
curriculum    ─┤
settings      ─┼─→ (leaf / independent)
search        ─┤
ingestion     ─┘
                    │
                    ▼
                 review ◀── auth (independent)
                    │
                    ▼
                 qa
                    │
                    ▼
              storage-admin
```

- **لا حلقات** (no cycles) — التبعيات اتجاهية دائماً.
- الميزات **تقرأ من `shared/`** فقط للتخزين والذكاء الاصطناعي.
- الميزات **تتواصل** عبر [`TOKENS`](src/core/di/tokens.ts) في حاوية DI.

---

## 🚀 التشغيل السريع (Quick Start)

### 1) التطوير المحلي (SQLite — صفر إعدادات)

```bash
git clone <repo>
cd curriculum-processing-rag-studio
npm install
cp .env.example .env.local        # اختياري — يعمل بدونه
npm run dev                       # http://localhost:3000
```

التطبيق ينشئ `local.db` تلقائياً عند أول تشغيل. اضغط **«تحميل بيانات تجريبية»** من لوحة التحكم لمعالجة كتاب الرياضيات النموذجي.

### 2) الإنتاج (PostgreSQL + Firestore)

```bash
DATABASE_URL=postgresql://user:pass@host:5432/app_db \
FIREBASE_SERVICE_ACCOUNT_FILE=./firebase-service-account.json \
GEMINI_API_KEY=sk-... \
npm run build && npm start
```

ثم طبّق مخطط الإنتاج:

```bash
npx drizzle-kit push
```

📖 للمزيد: [`docs/QUICK_START.md`](docs/QUICK_START.md)

---

## 🧪 الاختبار والفحص (Testing & Quality Gates)

| الأمر / Command | الغرض / Purpose |
|---|---|
| `npm run typecheck` | فحص الأنواع (TypeScript بدون emit) |
| `npm run lint`      | فحص ESLint |
| `npm run build`     | بناء إنتاجي كامل (Next.js) |
| `npm start`         | تشغيل بناء الإنتاج |
| `npm run dev`       | تشغيل التطوير مع HMR |

> يوصى بتشغيل `typecheck` و `lint` قبل كل commit. CI يفترض نجاحهما.

---

## 🏁 نظام Feature Flags

كل ميزة قابلة للتعطيل/التمكين دون كود. تُقرأ الأولوية من: **runtime override (DB)** ← **env** ← **`manifest.defaultState`**.

### تفعّيل / تعطيل (Toggle)

في [`.env.local`](.env.example):

```bash
FEATURE_INGESTION=enabled
FEATURE_CURRICULUM=disabled        # تُحجب /curriculum و /api/curriculum/upload
FEATURE_AUTH=maintenance           # قراءة فقط
```

أو برمجياً عبر [`featureFlagRegistry.setRuntimeOverride()`](src/core/feature-flags/registry.ts:35).

### كيف يعمل؟

1. الـ [middleware](src/middleware.ts) يستدعي `featureFlagRegistry.blockedRoutes()` ويعيد 404/503.
2. الـ [DI bootstrap](src/core/di/bootstrap.ts) يتخطى تسجيل خدمات الميزة المعطّلة.
3. صفحات الـ UI تقرأ `featureFlagRegistry.isEnabled(id)` وتعرض placeholder.

> انظر [`docs/STRUCTURE.md`](docs/STRUCTURE.md#feature-flags) للتفاصيل والأمثلة الكاملة.

---

## 💉 حاوية حقن التبعيات (DI Container)

[`DIContainer`](src/core/di/container.ts) — حاوية بسيطة قائمة على `Symbol` tokens:

```typescript
import { container, TOKENS } from "@/core";
import type { ISearchService } from "@/features/search/core/search.interface";

const search = container.resolve<ISearchService>(TOKENS.ISearchService);
const results = await search.search({ query: "قانون نيوتن", mode: "hybrid" });
```

- **Singleton** افتراضياً (مُنشأ مرة، مُعاد للجميع).
- **Transient / Request** متاح عبر [`Lifecycle`](src/core/di/lifecycle.ts).
- **Scopes** متاحة عبر `container.createScope()` (مفيدة للاختبارات).
- التسجيل يحدث تلقائياً في [`bootstrapContainer()`](src/core/di/bootstrap.ts) عند بدء التطبيق، بناءً على الـ manifests المسجّلة في [`manifests.ts`](src/core/feature-flags/manifests.ts).

---

## 🤝 المساهمة (Contributing)

1. اقرأ [`docs/STRUCTURE.md`](docs/STRUCTURE.md) لفهم الطبقات وقواعد الاستيراد.
2. لميزة جديدة: اتبع الدليل خطوة بخطوة في [`docs/ADDING_A_FEATURE.md`](docs/ADDING_A_FEATURE.md).
3. احترم **اتجاه التبعيات**: `ui → domain → data → core` (لا استيراد عكسي).
4. لا تستورد من ميزة أخرى إلا عبر **واجهة معلنة** في `core/*interface.ts`.
5. سجّل الميزة في [`manifests.ts`](src/core/feature-flags/manifests.ts) و [`env.ts`](src/core/config/env.ts).
6. أضف `FEATURE_<NAME>` إلى [`.env.example`](.env.example).

---

## 📚 الوثائق (Documentation)

| المستند / Doc | الغرض / Purpose |
|---|---|
| [`README.md`](README.md) | هذا الملف — نظرة عامة + Quick Start |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | التصميم المعماري الكامل (Motivation, Layers, DAG) |
| [`docs/STRUCTURE.md`](docs/STRUCTURE.md) | مرجع بنية المجلدات + قواعد الاستيراد + Feature Flags + DI |
| [`docs/QUICK_START.md`](docs/QUICK_START.md) | دليل مطور جديد — تشغيل + أمثلة |
| [`docs/ADDING_A_FEATURE.md`](docs/ADDING_A_FEATURE.md) | خطوة بخطوة لإضافة ميزة جديدة |
| `src/features/*/README.md` | توثيق كل ميزة على حدة |

---

## 🪪 الترخيص (License)

خاص (Private / Internal). جميع الحقوق محفوظة © 2026.

> **Project:** `StudyAI-Yemen` · **Version:** `v1.1.9` · **Author:** Ahmed Almaghz
