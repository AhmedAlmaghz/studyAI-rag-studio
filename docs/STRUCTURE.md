# البنية التفصيلية — Project Structure

> مرجع كامل لهيكل المجلدات، الطبقات، نظام Feature Flags، حاوية DI، قواعد الاستيراد، واتفاقيات التسمية.
>
> Complete reference for folder layout, layers, feature flags, DI container, import rules, and naming conventions.

> للمعمارية والدوافع رفيعة المستوى، اطلع على [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).
> للبدء كمطور جديد، اطلع على [`docs/QUICK_START.md`](QUICK_START.md).
> لإضافة ميزة جديدة، اطلع على [`docs/ADDING_A_FEATURE.md`](ADDING_A_FEATURE.md).

---

## 1. مخطط المجلدات (Folder Tree)

```
curriculum-processing-rag-studio/
├── src/
│   ├── core/                        # ━━ Cross-cutting primitives ━━
│   │   ├── types/
│   │   │   ├── ids.ts               # Branded id types (BookId, NodeId, ChunkId)
│   │   │   └── result.ts            # Result<T, E> + ok/err helpers
│   │   ├── errors/
│   │   │   ├── base-error.ts        # AppError hierarchy
│   │   │   └── feature-disabled.ts  # FeatureDisabledError
│   │   ├── logger/
│   │   │   └── logger.ts            # Structured logger + console impl
│   │   ├── config/
│   │   │   ├── env.ts               # zod-validated process.env
│   │   │   └── embedding.config.ts  # EMBEDDING_MODEL, dim, task types
│   │   ├── feature-flags/
│   │   │   ├── types.ts             # FeatureId, FeatureState, FeatureManifest
│   │   │   ├── registry.ts          # FeatureFlagRegistry singleton
│   │   │   └── manifests.ts         # CENTRAL: registers all 9 manifests
│   │   ├── di/
│   │   │   ├── container.ts         # DIContainer class + `container` singleton
│   │   │   ├── tokens.ts            # TOKENS (Symbol-based identifiers)
│   │   │   ├── lifecycle.ts         # "singleton" | "transient" | "request"
│   │   │   └── bootstrap.ts         # bootstrapContainer(manifests)
│   │   └── index.ts                 # Barrel re-export of public core
│   │
│   ├── shared/                      # ━━ Shared infrastructure adapters ━━
│   │   ├── db/
│   │   │   ├── index.ts             # Drizzle client factory
│   │   │   ├── dialect.ts           # sqlite | postgres detection
│   │   │   ├── schema.ts            # Re-exports active dialect schema
│   │   │   ├── schema.sqlite.ts     # SQLite tables
│   │   │   ├── schema.pg.ts         # Postgres tables
│   │   │   └── sqlite-init.ts       # Local DB bootstrap
│   │   ├── storage/
│   │   │   ├── types.ts             # StorageRepository interface
│   │   │   ├── firestore.ts         # FirestoreRepository
│   │   │   ├── postgres.ts          # PostgresRepository
│   │   │   ├── index.ts             # getRepository() factory
│   │   │   └── storage-runtime.ts   # Active backend selector
│   │   ├── ai/
│   │   │   ├── ai.ts                # Gemini client
│   │   │   ├── ai-config.ts         # Model + task type constants
│   │   │   ├── ai-client.ts         # createAiClient() factory
│   │   │   ├── firebase.ts          # Firebase Admin init
│   │   │   └── gemini-probe.ts      # Connectivity probe
│   │   ├── auth/
│   │   │   └── auth.ts              # Session helpers (edge-safe)
│   │   ├── ui/
│   │   │   ├── ui.tsx               # Card, SectionTitle, Badge, …
│   │   │   └── arabic-text.ts       # RTL + Arabic shaping utilities
│   │   └── util/
│   │       ├── util.ts              # uuid(), nowIso(), estimateTokens()
│   │       ├── markdown.ts          # Generic Markdown → AST
│   │       └── ranking.ts           # weightedRRF (shared by search + qa)
│   │
│   ├── features/                    # ━━ 9 independent feature modules ━━
│   │   ├── auth/
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── auth.interface.ts    # IAuthService
│   │   │   ├── domain/
│   │   │   │   ├── auth.service.ts      # Concret AuthService
│   │   │   │   └── session.ts          # Session cookies + verification
│   │   │   ├── api/
│   │   │   │   └── auth.actions.ts      # Server actions
│   │   │   ├── ui/
│   │   │   │   └── login-page.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── ingestion/               # 5-stage pipeline
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   ├── ingestion.interface.ts
│   │   │   │   └── pipeline.interface.ts
│   │   │   ├── data/
│   │   │   │   └── ingestion.repository.ts
│   │   │   ├── domain/
│   │   │   │   ├── ingestion.service.ts
│   │   │   │   ├── pipeline.service.ts
│   │   │   │   └── stages/
│   │   │   │       ├── parse.stage.ts
│   │   │   │       ├── enrich.stage.ts
│   │   │   │       ├── build.stage.ts
│   │   │   │       ├── embed.stage.ts
│   │   │   │       └── validate.stage.ts
│   │   │   ├── api/
│   │   │   │   ├── upload.route.ts
│   │   │   │   └── books/exists.route.ts
│   │   │   ├── ui/
│   │   │   │   ├── upload-page.tsx
│   │   │   │   └── load-sample-button.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── curriculum/              # Fast-track import
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── curriculum.interface.ts
│   │   │   ├── data/
│   │   │   │   └── curriculum.repository.ts
│   │   │   ├── domain/
│   │   │   │   └── curriculum.service.ts
│   │   │   ├── api/
│   │   │   │   └── upload.route.ts
│   │   │   ├── ui/
│   │   │   │   └── curriculum-page.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── question-bank/           # MoE questions
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── question-bank.interface.ts
│   │   │   ├── data/
│   │   │   │   └── question-bank.repository.ts
│   │   │   ├── domain/
│   │   │   │   └── question-bank.service.ts
│   │   │   ├── api/
│   │   │   │   ├── question-bank.route.ts
│   │   │   │   └── upload.route.ts
│   │   │   ├── ui/
│   │   │   │   └── question-bank-page.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── review/                  # Book review + remediation
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   ├── review.interface.ts
│   │   │   │   └── remediation.interface.ts
│   │   │   ├── data/
│   │   │   │   └── review.repository.ts
│   │   │   ├── domain/
│   │   │   │   ├── review.service.ts
│   │   │   │   ├── remediation.service.ts
│   │   │   │   └── remediation.legacy-bridge.ts
│   │   │   ├── api/
│   │   │   │   └── books/[id]/
│   │   │   │       ├── route.ts
│   │   │   │       ├── node/route.ts
│   │   │   │       ├── publish/route.ts
│   │   │   │       └── remediate/route.ts
│   │   │   ├── ui/
│   │   │   │   ├── books-list-page.tsx
│   │   │   │   ├── book-detail-page.tsx
│   │   │   │   ├── review-tree.tsx
│   │   │   │   ├── publish-controls.tsx
│   │   │   │   ├── delete-book-button.tsx
│   │   │   │   └── remediation-panel.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── qa/                      # Retrieval quality harness
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── qa.interface.ts
│   │   │   ├── data/
│   │   │   │   └── qa.repository.ts
│   │   │   ├── domain/
│   │   │   │   └── qa.service.ts
│   │   │   ├── api/
│   │   │   │   └── qa/[id]/route.ts
│   │   │   ├── ui/
│   │   │   │   └── qa-panel.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── search/                  # Hybrid search
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── search.interface.ts
│   │   │   ├── data/
│   │   │   │   └── search.repository.ts
│   │   │   ├── domain/
│   │   │   │   └── search.service.ts
│   │   │   ├── api/
│   │   │   │   └── search.route.ts
│   │   │   ├── ui/
│   │   │   │   ├── search-page.tsx
│   │   │   │   └── components/
│   │   │   │       ├── ChunkResultCard.tsx
│   │   │   │       ├── NodeResultCard.tsx
│   │   │   │       ├── FilterChips.tsx
│   │   │   │       ├── ModeToggle.tsx
│   │   │   │       ├── StatsPanel.tsx
│   │   │   │       ├── ResultsList.tsx
│   │   │   │       ├── LoadingSkeleton.tsx
│   │   │   │       ├── EmptyStates.tsx
│   │   │   │       ├── history.ts
│   │   │   │       ├── highlight.ts
│   │   │   │       └── types.ts
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   ├── settings/                # Runtime settings
│   │   │   ├── core/
│   │   │   │   ├── types.ts
│   │   │   │   └── settings.interface.ts
│   │   │   ├── data/
│   │   │   │   └── settings.repository.ts
│   │   │   ├── domain/
│   │   │   │   └── settings.service.ts
│   │   │   ├── api/
│   │   │   │   ├── settings.route.ts
│   │   │   │   ├── test.route.ts
│   │   │   │   └── test-gemini.route.ts
│   │   │   ├── ui/
│   │   │   │   ├── settings-page.tsx
│   │   │   │   └── settings-form.tsx
│   │   │   ├── manifest.ts
│   │   │   └── README.md
│   │   │
│   │   └── storage-admin/           # Operator-only jobs
│   │       ├── core/
│   │       │   ├── types.ts
│   │       │   └── storage-admin.interface.ts
│   │       ├── data/                # (none — uses shared/storage directly)
│   │       ├── domain/
│   │       │   └── storage-admin.service.ts
│   │       ├── api/
│   │       │   ├── drift.route.ts
│   │       │   ├── reembed.route.ts
│   │       │   ├── retention.route.ts
│   │       │   └── schema-migration.route.ts
│   │       ├── ui/                  # (none — admin-only)
│   │       ├── manifest.ts
│   │       └── README.md
│   │
│   ├── app/                         # ━━ Next.js App Router (thin) ━━
│   │   ├── layout.tsx               # Root layout (RTL, fonts)
│   │   ├── page.tsx                 # Dashboard
│   │   ├── upload/page.tsx          # → ingestion
│   │   ├── books/                   # → review
│   │   ├── search/page.tsx          # → search
│   │   ├── settings/page.tsx        # → settings
│   │   ├── curriculum/page.tsx      # → curriculum
│   │   ├── question-bank/page.tsx   # → question-bank
│   │   ├── login/page.tsx           # → auth
│   │   ├── architecture/page.tsx    # In-app docs viewer
│   │   └── api/                     # Thin handlers → features/*/api/*
│   │       ├── upload/route.ts
│   │       ├── search/route.ts
│   │       ├── settings/...
│   │       ├── books/...
│   │       ├── jobs/...
│   │       └── ...
│   ├── components/ui.tsx            # (legacy shim — prefer shared/ui)
│   ├── config/embedding.config.ts   # (legacy shim — prefer core/config)
│   ├── db/                          # (legacy shim — prefer shared/db)
│   ├── lib/                         # (legacy shim — being migrated)
│   └── middleware.ts                # Edge middleware (auth + feature flag)
│
├── docs/                            # ━━ Documentation ━━
│   ├── ARCHITECTURE.md              # High-level design (motivation, layers)
│   ├── STRUCTURE.md                 # ← this file
│   ├── QUICK_START.md               # New-developer onboarding
│   ├── ADDING_A_FEATURE.md          # Step-by-step guide
│   └── QA.md                        # Quality plan & acceptance criteria
│
├── public/samples/                  # Demo Markdown files
├── .env.example                     # Template for .env.local
├── drizzle.config.json
├── firestore.indexes.json
├── firestore.vector-indexes.md
├── next.config.ts
├── eslint.config.mjs
├── postcss.config.mjs
├── tailwind.config (via PostCSS)
├── tsconfig.json
└── package.json
```

---

## 2. الطبقات الأربع (The Four Layers)

كل ميزة مقسّمة داخلياً إلى **أربع طبقات** باتجاه تبعيات أحادي:

```
        ┌────────────────────────────────────┐
        │                  UI                │  ← React / Route handlers
        │  (ui/, api/)                       │
        └──────────────┬─────────────────────┘
                       │ delegates
        ┌──────────────▼─────────────────────┐
        │               Domain               │  ← Business logic
        │  (domain/, stages/)                │
        └──────┬───────────────────┬─────────┘
               │                   │
   ┌───────────▼──────┐   ┌────────▼────────┐
   │       Data       │   │       Core      │  ← Types & I/O
   │  (data/)         │   │  (core/)        │
   └───────────┬──────┘   └────────▲────────┘
               │                   │
               └─────────►─────────┘
                  (Data depends on Core too)
```

### 2.1 [`core/`](src/features/*/core/) — الأنواع والعقود (Pure types & contracts)

- **ما يوجد:** `types.ts`, `*interface.ts`, `errors.ts`
- **مسؤولية:** تعريف الأنواع، الواجهات، الأخطاء، Tokens.
- **لا يحتوي:** منطق، I/O، استيرادات من `data/` أو `domain/`.
- **يستورد من:** `@/core/*`, `@/shared/*` (types only).

```typescript
// src/features/search/core/search.interface.ts
export interface ISearchService {
  search(params: SearchParams): Promise<SearchResult>;
}
```

### 2.2 [`data/`](src/features/*/data/) — طبقة البيانات (Repositories)

- **ما يوجد:** `*.repository.ts` — تطبيقات Drizzle، Firestore، التخزين.
- **مسؤولية:** كل عمليات القراءة/الكتابة الخام.
- **لا يحتوي:** قواعد عمل، استدعاءات AI.
- **يستورد من:** `@/core/*`, `@/shared/db`, `@/shared/storage`.

```typescript
// src/features/review/data/review.repository.ts
export class ReviewRepository {
  async findBook(id: BookId): Promise<Book | null> { /* ... */ }
  async updateNode(id: NodeId, patch: NodePatch): Promise<void> { /* ... */ }
}
```

### 2.3 [`domain/`](src/features/*/domain/) — منطق العمل (Use-cases)

- **ما يوجد:** `*.service.ts`, `stages/*.ts` (للأنابيب الطويلة).
- **مسؤولية:** orchestrates، validation، التحويلات، استدعاءات AI.
- **لا يحتوي:** React، Drizzle schema، fetch مباشر.
- **يستورد من:** `@/core/*`, **own** `data/`, `@/shared/ai`, **published interfaces of other features**.

```typescript
// src/features/search/domain/search.service.ts
export class SearchService implements ISearchService {
  constructor(
    private readonly repo: SearchRepository,
    private readonly ai: AiClient,
  ) {}

  async search(params: SearchParams): Promise<SearchResult> {
    const chunks = await this.repo.hybridSearch(params);
    return this.rerank(chunks, params);
  }
}
```

### 2.4 [`ui/`](src/features/*/ui/) + [`api/`](src/features/*/api/) — الواجهة (Thin)

- **ui/:** React Server/Client Components، App Router pages.
- **api/:** Next.js Route Handlers (REST endpoints).
- **مسؤولية:** تجميع البيانات + استدعاء `domain` services.
- **لا يحتوي:** منطق عمل، استعلامات Drizzle مباشرة.
- **يستورد من:** `@/core/*`, own `domain/`, `@/shared/ui`.

```typescript
// src/app/upload/page.tsx (thin)
import { UploadPage } from "@/features/ingestion/ui/upload-page";
export default function Page() {
  return <UploadPage />;
}
```

```typescript
// src/features/ingestion/api/upload.route.ts
import { IngestionService } from "../domain/ingestion.service";
export async function POST(req: Request) {
  const service = new IngestionService(/* DI-resolved deps */);
  return Response.json(await service.processUpload(await req.json()));
}
```

---

## 3. الطبقات الخارجية (Top-level Layers)

### 3.1 [`src/core/`](src/core/) — البذور المشتركة

أدوات أفقية لا تنتمي لميزة بعينها:

| ملف / File | المسؤولية / Responsibility |
|---|---|
| `types/result.ts` | `Result<T, E>` + `ok()` / `err()` helpers |
| `types/ids.ts` | Branded id types (`BookId`, `NodeId`, `ChunkId`) |
| `errors/base-error.ts` | `AppError` hierarchy |
| `errors/feature-disabled.ts` | `FeatureDisabledError` |
| `logger/logger.ts` | Structured logger |
| `config/env.ts` | zod-validated `process.env` |
| `config/embedding.config.ts` | Embedding constants (single source of truth) |
| `feature-flags/registry.ts` | `FeatureFlagRegistry` |
| `feature-flags/manifests.ts` | تسجيل المميزات الـ 9 |
| `di/container.ts` | `DIContainer` + singleton |
| `di/tokens.ts` | `TOKENS` Symbol table |
| `di/lifecycle.ts` | `Lifecycle` type |

### 3.2 [`src/shared/`](src/shared/) — محولات البنية التحتية

كل ما يمكن أن يحل محله تطبيق آخر بدون كسر الميزات:

| مجلد / Folder | المسؤولية / Responsibility |
|---|---|
| `db/` | Drizzle client + schema (`sqlite`, `pg`) |
| `storage/` | `StorageRepository` interface + 3 implementations |
| `ai/` | Gemini client + probe + Firebase Admin |
| `auth/` | Edge-safe session helpers |
| `ui/` | Reusable React primitives (`Card`, `Badge`, …) |
| `util/` | `uuid`, `nowIso`, `markdown`, `ranking` |

> **قاعدة:** `shared/` لا يستورد أبداً من `features/` — يجب أن يبقى قابلاً للحذف والنسخ لمشروع آخر.

### 3.3 [`src/features/`](src/features/) — 9 ميزات مستقلة

- كل ميزة تملك `manifest.ts` + `README.md`.
- التواصل بين الميزات: **عبر DI tokens فقط** (لا استيراد مباشر لـ `domain/` أو `data/` من ميزة أخرى).
- التواصل مع البنية التحتية: **عبر `shared/` فقط**.

### 3.4 [`src/app/`](src/app/) — Next.js App Router رفيع

- يحتوي **فقط** على `layout.tsx` + `page.tsx` للصفحات + `route.ts` للـ API.
- كل صفحة `<Page />` تقريباً هي import + render من ميزة مقابلة.
- **لا منطق** هنا.

---

## 4. نظام Feature Flags

### 4.1 الحالات الثلاث (States)

| الحالة / State | المعنى / Meaning |
|---|---|
| `enabled` | الميزة مفعلة بالكامل (default). |
| `disabled` | كل routes ترجع 404/503، والـ DI لا يسجّل services. |
| `maintenance` | قراءة فقط — الـ UI تعرض البيانات لكن mutations محجوبة. |

### 4.2 ترتيب الأولوية (Resolution Order)

[`FeatureFlagRegistry.getState()`](src/core/feature-flags/registry.ts:12) يفحص:

```
1. runtime override (DB-backed, hot-reload)
       ▼
2. env var: FEATURE_<ID_UPPER_SNAKE>
       ▼
3. manifest.defaultState
       ▼
4. "disabled" (fallback)
```

### 4.3 بنية الـ Manifest

كل ميزة تصرّح بـ [`FeatureManifest`](src/core/feature-flags/types.ts:14):

```typescript
// src/features/curriculum/manifest.ts
import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { CurriculumService } from "./domain/curriculum.service";
import { CurriculumRepository } from "./data/curriculum.repository";

export const curriculumManifest: FeatureManifest = {
  id: "curriculum",
  name: "استيراد المناهج",
  description: "رفع ملفات المناهج المبسطة بـ YAML frontmatter",
  defaultState: "enabled",
  routes: ["/curriculum"],
  apiRoutes: ["/api/curriculum/upload"],
  dependsOn: [],
  register: (c) => {
    c.register(TOKENS.ICurriculumService, () => {
      const repo = new CurriculumRepository();
      return new CurriculumService(repo);
    });
  },
};
```

### 4.4 تسجيل مركزي (Central Registration)

كل الـ manifests تُجمع في [`src/core/feature-flags/manifests.ts`](src/core/feature-flags/manifests.ts) (الترتيب topologically: الأوراق أولاً، المعتمدة لاحقاً).

### 4.5 أمثلة (Examples)

**تعطيل عبر env:**
```bash
# .env.local
FEATURE_QA=disabled
```

**تعطيل برمجياً (runtime override):**
```typescript
import { featureFlagRegistry } from "@/core/feature-flags/registry";
featureFlagRegistry.setRuntimeOverride("qa", "maintenance");
```

**التحقق في الكود:**
```typescript
import { featureFlagRegistry } from "@/core";

if (!featureFlagRegistry.isEnabled("qa")) {
  return new Response("Feature disabled", { status: 503 });
}
```

**حجب routes في middleware:**
```typescript
import { featureFlagRegistry } from "@/core";

const blocked = new Set(featureFlagRegistry.blockedRoutes());
if (blocked.has(req.nextUrl.pathname)) {
  return NextResponse.rewrite(new URL("/feature-disabled", req.url));
}
```

---

## 5. حاوية حقن التبعيات (DI Container)

### 5.1 الواجهة (API)

[`DIContainer`](src/core/di/container.ts) — حاوية بسيطة، `Symbol` tokens، ثلاث دورات حياة.

```typescript
container.register<T>(token: symbol, factory: () => T, lifecycle?: Lifecycle): void
container.resolve<T>(token: symbol): T
container.tryResolve<T>(token: symbol): T | null
container.isRegistered(token: symbol): boolean
container.createScope(): DIContainer
container.clear(): void           // clear singletons only
```

### 5.2 رموز الخدمات (Tokens)

[`TOKENS`](src/core/di/tokens.ts) — `Symbol` فريد لكل خدمة:

```typescript
export const TOKENS = {
  IPipelineService: Symbol("IPipelineService"),
  ISearchService: Symbol("ISearchService"),
  IReviewService: Symbol("IReviewService"),
  IRemediationService: Symbol("IRemediationService"),
  IQaService: Symbol("IQaService"),
  IQuestionBankService: Symbol("IQuestionBankService"),
  ICurriculumService: Symbol("ICurriculumService"),
  IIngestionService: Symbol("IIngestionService"),
  ISettingsService: Symbol("ISettingsService"),
  IAuthService: Symbol("IAuthService"),
  IStorageAdminService: Symbol("IStorageAdminService"),
  IDriftService: Symbol("IDriftService"),
  IReembeddingService: Symbol("IReembeddingService"),
  StorageRepository: Symbol("StorageRepository"),
  IngestionRepository: Symbol("IngestionRepository"),
  ReviewRepository: Symbol("ReviewRepository"),
  QaRepository: Symbol("QaRepository"),
  PipelineService: Symbol("PipelineService"),
  AiClient: Symbol("AiClient"),
  DbClient: Symbol("DbClient"),
  ILogger: Symbol("ILogger"),
} as const;
```

### 5.3 Bootstrap

[`bootstrapContainer()`](src/core/di/bootstrap.ts:11) تُستدعى عند بدء التطبيق:

```typescript
// src/core/di/bootstrap.ts
export function bootstrapContainer(manifests = featureFlagRegistry.allManifests()): void {
  container.register(TOKENS.ILogger, () => logger, "singleton");

  for (const manifest of manifests) {
    if (featureFlagRegistry.isEnabled(manifest.id)) {
      manifest.register?.(container);   // ← DI registrations run here
    } else {
      logger.info(`Skipping disabled feature: ${manifest.id}`);
    }
  }
}
```

### 5.4 أمثلة (Examples)

**تسجيل خدمة (داخل `manifest.ts`):**
```typescript
register: (c) => {
  c.register(TOKENS.ISearchService, () => {
    const repo = new SearchRepository(getRepository());
    const ai = createAiClient();
    return new SearchService(repo, ai);
  });
}
```

**حل تبعية (داخل route handler):**
```typescript
// src/features/search/api/search.route.ts
import { container, TOKENS } from "@/core";
import type { ISearchService } from "@/features/search/core/search.interface";

const search = container.resolve<ISearchService>(TOKENS.ISearchService);
export async function POST(req: Request) {
  const params = await req.json();
  return Response.json(await search.search(params));
}
```

**حُل آمن (optional dependency):**
```typescript
const qa = container.tryResolve<IQaService>(TOKENS.IQaService);
if (qa) {
  await qa.run();
}
```

**Scope للاختبار:**
```typescript
const scope = container.createScope();
scope.clear();
const service = scope.resolve<ICurriculumService>(TOKENS.ICurriculumService);
```

---

## 6. مخطط التبعيات (Inter-feature DAG)

```
                    ┌────────────────────┐
                    │   shared/* (infra) │ ← الجميع يقرأ
                    └────────────────────┘
                              ▲
                              │
   ┌─────────────┐  ┌─────────┴──────┐  ┌─────────────┐
   │ question-   │  │   curriculum   │  │   settings  │  (LEAF)
   │   bank      │  │                │  │             │
   └─────────────┘  └────────────────┘  └─────────────┘

   ┌─────────────┐  ┌────────────────────┐
   │   search    │  │     ingestion      │  (LEAF)
   └─────────────┘  └────────────────────┘
                            ▲
                            │
                     ┌──────┴───────┐
                     │   review     │  ← auth (independent)
                     └──────┬───────┘
                            ▲
              ┌─────────────┴─────────────┐
              │             qa             │  ← depends on ingestion + search
              └─────────────┬─────────────┘
                            ▲
                  ┌─────────┴────────┐
                  │  storage-admin   │  ← depends on ingestion + review
                  └──────────────────┘

                  ┌──────────┐
                  │   auth   │  (independent)
                  └──────────┘
```

**القواعد:**

1. **لا حلقات** — `dependsOn` يجب أن يكون topologically sortable.
2. **ورقة (leaf)** = `dependsOn: []` (تعتمد فقط على `shared/` و `core/`).
3. **الميزة المعطّلة** = `manifest.register` لا يُستدعى → لا services في DI، routes محجوبة.
4. **الميزة المعتمدة** المعطّلة = الميزة المعتمدة عليها تبقى عاملة، لكن معطّلة رسمياً.

---

## 7. قواعد الاستيراد (Import Rules)

### 7.1 مسموح (Allowed)

```typescript
// داخل الميزة الواحدة (intramural):
ui/*      →  domain/*  →  data/*  →  core/*
ui/*      →  core/*    (لـ types فقط)
data/*    →  core/*
domain/*  →  core/*

// إلى الطبقات الخارجية:
core/*    →  (لا شيء — بذور)
data/*    →  shared/db, shared/storage
domain/*  →  shared/ai, shared/storage, shared/util
ui/*      →  shared/ui, shared/util

// عبر الميزات (inter-feature):
feature/A/domain/*  →  feature/B/core/*  (الواجهات فقط، أبداً data/ أو domain/)
```

### 7.2 ممنوع (Forbidden)

```typescript
// ❌ ميزة تستورد من internal لميزة أخرى
import { ReviewService } from "@/features/review/domain/review.service";

// ✅ الصواب: استورد الواجهة فقط
import type { IReviewService } from "@/features/review/core/review.interface";

// ❌ shared يستورد من feature
import { IngestionService } from "@/features/ingestion/domain/ingestion.service";

// ❌ core يستورد من feature أو shared
import { … } from "@/shared/…";

// ❌ ui يحتوي منطق
const validated = input.filter(/* ... */);  // هذا في domain/

// ❌ data يحتوي قواعد عمل
if (book.status === "published") repo.delete(book);  // هذا في domain/
```

### 7.3 فحص سريع (Quick Check)

قبل كل PR، اسأل نفسك:

> هل اتجاه التبعيات صحيح؟  
> هل استوردت من feature آخر؟ إذا نعم، هل استوردت **واجهة** فقط؟  
> هل وضعت منطقاً في `data/` أو `ui/` بدلاً من `domain/`؟

---

## 8. اتفاقيات التسمية (Naming Conventions)

### 8.1 المجلدات (Folders)

| النمط / Pattern | مثال / Example |
|---|---|
| `kebab-case` للميزات | `question-bank`, `storage-admin` |
| `kebab-case` للملفات | `ingestion.repository.ts`, `curriculum-page.tsx` |
| `PascalCase` لمكونات React | `BooksListPage.tsx`, `FilterChips.tsx` |
| `kebab-case` لـ route handlers | `upload.route.ts`, `exists.route.ts` |

### 8.2 الرموز (Symbols)

| النمط / Pattern | مثال / Example |
|---|---|
| `IXxxService` (واجهة) | `ISearchService`, `IRemediationService` |
| `XxxService` (تطبيق) | `SearchService`, `ReviewService` |
| `IXxxRepository` / `XxxRepository` | `IngestionRepository` |
| `IXxxClient` / `createXxxClient` | `AiClient`, `createAiClient` |
| `IXxxRoute` (لوحدها) | `QaRoute` |

### 8.3 متغيرات البيئة (Env Vars)

| النمط / Pattern | مثال / Example |
|---|---|
| `FEATURE_<ID>` (SNAKE) | `FEATURE_QUESTION_BANK`, `FEATURE_STORAGE_ADMIN` |
| `GEMINI_*`, `FIREBASE_*`, `DATABASE_*` | `GEMINI_API_KEY`, `FIREBASE_PROJECT_ID` |
| `ADMIN_*` | `ADMIN_PASSWORD` |

### 8.4 الـ IDs المسماة (Branded IDs)

في [`src/core/types/ids.ts`](src/core/types/ids.ts):

```typescript
export type BookId = string & { readonly __brand: "BookId" };
export type NodeId = string & { readonly __brand: "NodeId" };
export type ChunkId = string & { readonly __brand: "ChunkId" };
```

> الفائدة: منع الخلط بين المعرّفات في وقت الترجمة.

---

## 9. ملخص سريع (TL;DR)

| السؤال / Question | الجواب / Answer |
|---|---|
| أين أضع كود جديد؟ | داخل `src/features/<my-feature>/` في الطبقة المناسبة. |
| كيف أضيف ميزة؟ | [`docs/ADDING_A_FEATURE.md`](ADDING_A_FEATURE.md) |
| كيف أعطّل ميزة؟ | `FEATURE_<ID>=disabled` في `.env.local`. |
| كيف أحل تبعية؟ | `container.resolve<T>(TOKENS.…)` أو `tryResolve`. |
| هل يمكن لميزة أن تستورد من أخرى؟ | فقط **واجهة** من `core/*interface.ts`. |
| ما الذي يبقى في `lib/`؟ | طبقة توافق قديم أثناء الهجرة. الهدف: حذفها. |
| من يستورد من `shared/`؟ | الجميع (features + الـ app). |
| من يستورد من `core/`؟ | الجميع. |
| من يستورد من `features/`؟ | `app/` (للـ pages/route handlers فقط) وميزات أخرى (للواجهات فقط). |
