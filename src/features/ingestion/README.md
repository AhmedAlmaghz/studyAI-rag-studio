# Ingestion Feature

> **Feature ID:** `ingestion` • **Default state:** `enabled`

## المسؤولية (Responsibility)

The ingestion feature receives Markdown files (textbooks / curricula), runs
them through a 5-stage pipeline, and persists the result in the active
storage backend (Firestore / Postgres / SQLite). It also exposes a
lightweight "book already exists?" pre-check so the upload UI can offer
the reviewer a *bump* vs *incremental* choice.

This feature is the **upstream** of every other feature that operates on
stored content: review, QA, remediation, and search all consume what
ingestion has written.

## الواجهات العامة (Public Interfaces)

| Token / Export | Purpose |
|---|---|
| `IIngestionService` | High-level orchestration: `processUpload`, `checkBookExists`. |
| `IPipelineService` | Low-level pipeline runner: `run`, `validate`. |
| `IngestionRepository` | Thin data layer over the storage backend. |
| `PipelineService` | Concrete `IPipelineService` (delegates to `@/lib/pipeline`). |
| `IngestionService` | Concrete `IIngestionService`. |
| `IngestionManifest` | DI / feature-flag registration. |
| `BOOK_META`, `SOURCE_FILE`, `PIPELINE_RESULT`, `VALIDATION_RESULT` | Public types. |

## بنية المجلد (Module Layout)

```
features/ingestion/
├── core/
│   ├── ingestion.interface.ts    # IIngestionService
│   ├── pipeline.interface.ts     # IPipelineService
│   └── types.ts                  # BookMeta, SourceFile, PipelineResult, …
├── data/
│   └── ingestion.repository.ts   # Storage wrapper (find / save / listChunks)
├── domain/
│   ├── ingestion.service.ts      # Orchestrates the whole flow
│   ├── pipeline.service.ts       # Delegates to @/lib/pipeline (5 stages)
│   └── stages/
│       ├── parse.stage.ts        # Markdown → sections
│       ├── enrich.stage.ts       # LLM enrichment (keywords / type / summary)
│       ├── build.stage.ts        # Sections → node graph + path tokens
│       ├── embed.stage.ts        # Chunks → embeddings
│       └── validate.stage.ts     # Structural validation
├── api/
│   ├── upload.route.ts           # POST /api/upload
│   └── books/exists.route.ts     # POST /api/books/exists
├── ui/
│   ├── upload-page.tsx           # /upload (drop zone, mode chooser, stages)
│   └── load-sample-button.tsx    # "تحميل بيانات تجريبية"
├── manifest.ts                   # DI + feature-flag registration
└── README.md                     # this file
```

## التبعيات (Dependencies)

| Depended on | Why |
|---|---|
| `@/shared/storage` | Persistence (Firestore / Postgres / SQLite). |
| `@/shared/ai/ai-client` | Embedding API (Gemini). |
| `@/shared/util` | `uuid`, `nowIso`, `EMBEDDING_SCHEMA_VERSION`. |
| `@/lib/pipeline` (legacy) | The actual stage implementations (parse / enrich / build / embed / validate). |
| `@/lib/service` (legacy) | `recordJob` for the processing-job audit log. |
| `@/lib/reembedding` (legacy) | `planIncremental` for the "incremental" mode. |
| `@/core/di/tokens` | DI tokens for cross-feature resolution. |
| `@/core/feature-flags/types` | `FeatureManifest` shape. |

The feature has **no upward dependencies** on the curriculum, question-bank,
review, QA, or search features. Those each *call into* ingestion in turn.

## مراحل خط الأنابيب (Pipeline Stages)

```
┌────────┐  ┌────────┐  ┌───────┐  ┌───────┐  ┌──────────┐
│ PARSE  │→ │ ENRICH │→ │ BUILD │→ │  EMBED │→ │ VALIDATE │
│   (A)  │  │  (B)   │  │  (C)  │  │  (D)   │  │   (E)    │
└────────┘  └────────┘  └───────┘  └───────┘  └──────────┘
```

| Stage | Input | Output | Cost |
|---|---|---|---|
| **A — parse** | Raw Markdown | Flat `RawSection[]` + tree | Local (free) |
| **B — enrich** | Sections | Keywords + type + summary | LLM tokens |
| **C — build** | Sections | `ContentNode[]` + path tokens | Local (free) |
| **D — embed** | Chunks | 1536-dim Gemini vectors | LLM tokens (the dominant cost) |
| **E — validate** | Nodes + chunks | `ValidationFinding[]` | Local (free) |

Each stage's status (pending / running / ok / skipped / failed / warning)
is recorded in `StageResult[]` and streamed back to the UI so the
upload page can render a live progress bar.

## الأوضاع (Modes)

When the upload pre-check finds an existing book, the UI prompts the
reviewer to choose between two strategies:

* **`bump`** — new version, full re-processing (default).
  Old version stays readable for ≥30 days (retention policy).
* **`incremental`** — diff by `contentHash`; embed only the chunks whose
  content changed, copy the rest. Costs less LLM budget but only re-uses
  vectors when the storage backend exposes the original 1536-dim vectors
  (currently only Firestore; SQLite / Postgres fall back to re-embed
  everything for the affected nodes).

## استخدام (Usage)

### From another feature (via DI)

```ts
import { resolve } from "@/core/di/bootstrap";
import { TOKENS } from "@/core/di/tokens";
import type { IIngestionService } from "@/features/ingestion/core/ingestion.interface";

const ingestion = resolve<IIngestionService>(TOKENS.IIngestionService);
const result = await ingestion.processUpload({ ... });
```

### From a route handler (direct instantiation)

```ts
import { IngestionService } from "@/features/ingestion/domain/ingestion.service";
const service = new IngestionService();
const result = await service.processUpload(input);
```

This is the pattern used by `src/features/ingestion/api/upload.route.ts`
and the books-exists pre-check.

## الميزة (Feature Flag)

The feature is **enabled by default**. To temporarily disable it (e.g.
during a maintenance window) set the entry in
[`src/core/feature-flags/manifests.ts`](../../core/feature-flags/manifests.ts):

```ts
ingestionManifest.defaultState = "maintenance";
```

When disabled, the DI container skips registering its services, and any
API route under `/api/upload` or `/api/books/exists` will throw a
"feature disabled" error (handled centrally by
[`@/core/errors/feature-disabled`](../../core/errors/feature-disabled)).

## التشغيل والصيانة (Operations & Maintenance)

* **Vector schema version** lives in
  [`EMBEDDING_SCHEMA_VERSION`](../../core/config/embedding.config.ts) —
  bumping it forces a full re-embed on the next ingestion.
* **Drift detection** is a separate scheduled job (Storage Admin
  feature). Drifted chunks auto-flag their source node for re-embedding.
* **Retention cleanup** removes versions inactive for ≥30 days.
* **Job log** (`processing_jobs` table) records every ingestion with
  timing + outcome for admin monitoring.

## تطوير (Development)

* The 565-line `src/lib/pipeline.ts` is preserved verbatim as the
  single source of truth for the stage implementations. The feature
  layer above it is intentionally thin so a future refactor can split
  each stage into its own module without breaking any caller.
* When adding a new field to `BookDTO` (e.g. `languageId`), update
  both `src/shared/storage/types.ts` AND the storage backends in
  `src/shared/storage/{firestore,postgres}.ts` AND the seed scripts
  in `src/app/api/seed/`.
* When adding a new pipeline stage, register it in
  `IPipelineService.run` (which currently delegates to `runPipeline`),
  and update the `ORDER` array in the upload page UI so the stage
  appears in the progress list.
