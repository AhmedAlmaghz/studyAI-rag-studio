# Quality Assurance (QA) Feature

> **Feature ID:** `qa` • **Default state:** `enabled` • **Depends on:** `ingestion`, `search`

## المسؤولية (Responsibility)

The QA feature is the **retrieval-quality harness** (Deliverable #8).
It generates ~50 reference questions from each book's content tree,
persists them in the relational DB, then re-runs the retrieval
pipeline (with the `RETRIEVAL_QUERY` embedding task) and measures
**hit-rate@5** + **MRR** against the expected node path for each
question.

This is the only way to **objectively measure whether a chunking /
embedding upgrade is an improvement** for a given book. The numbers
are surfaced in the `QaPanel` on the book-detail page so reviewers
can see the retrieval quality at a glance.

## الواجهات العامة (Public Interfaces)

| Token / Export | Purpose |
|---|---|
| `IQaService` | Public service: `generate`, `saveQuestions`, `listQuestions`, `runEvaluation`, `regenerate`. |
| `QaService` | Concrete `IQaService`. |
| `QaRepository` | Data layer over the `reference_questions` table + chunk vector read. |
| `QaManifest` | DI / feature-flag registration. |
| `REFERENCE_QUESTION`, `QA_RUN_RESULT`, `QA_SAMPLE_ENTRY` | Public types. |
| `generateReferenceQuestions(nodes)` | Pure function: node tree → questions. |
| `cosine(a, b)` | Cosine similarity for L2-normalized vectors. |

## بنية المجلد (Module Layout)

```
features/qa/
├── core/
│   ├── qa.interface.ts       # IQaService
│   └── types.ts              # ReferenceQuestion, QaRunResult, …
├── data/
│   └── qa.repository.ts      # reference_questions + chunk-vector read
├── domain/
│   └── qa.service.ts         # generate + persist + evaluate
├── api/
│   └── qa/[id]/route.ts      # POST = generate, GET = run
├── ui/
│   └── qa-panel.tsx          # /books/[id] panel
├── manifest.ts
└── README.md
```

## التبعيات (Dependencies)

| Depended on | Why |
|---|---|
| `@/db` (relational) | `reference_questions` table. |
| `@/shared/ai/ai` | `embedQuery` (RETRIEVAL_QUERY task). |
| `@/shared/storage` | Storage repository to ensure the active backend is initialized. |
| `@/lib/service` (legacy) | `getBookDetail` to build the node→path map. |
| `@/lib/qa` (legacy) | Re-exports the canonical `cosine` and the per-node templates. |
| `@/core/di/tokens` | DI tokens. |
| `@/core/feature-flags/types` | `FeatureManifest` shape. |

The QA feature is a **read-mostly** feature: it never writes to the
content / chunk tables; it only inserts into `reference_questions`.

## دورة الاستخدام (Usage Lifecycle)

The QA panel exposes two buttons:

1. **① توليد الأسئلة المرجعية** — calls `POST /api/qa/{id}` which
   delegates to `QaService.regenerate`. The node tree is converted
   into ~50 templated questions (one per node, plus a paraphrase for
   `lesson` / `section` nodes), then persisted.
2. **② تشغيل تقييم الاسترجاع** — calls `GET /api/qa/{id}?run=true`
   which delegates to `QaService.runEvaluation`. Each question is
   embedded with `RETRIEVAL_QUERY` and cosine-ranked against the
   active version's chunks. The result includes:
   - `evaluated` — number of questions actually scored.
   - `hitRateAt5` — fraction of questions whose top-5 contains a chunk
     from the expected node path.
   - `mrr` — Mean Reciprocal Rank (1/rank for the first correct hit).
   - `sample` — first 8 questions with the expected / top path
     verdicts, for human inspection.

## Question Templates

Per node type, the question template is:

| Type | Template |
|---|---|
| `definition` | `ما المقصود بـ"${title}"؟` |
| `example` | `اذرب مثالاً على ${title}.` |
| `exercise` | `كيف أحل تمرين ${title}؟` |
| `activity` | `ما خطوات نشاط ${title}؟` |
| `tip` | `ما النصيحة المتعلقة بـ${title}؟` |
| `lesson` | `اشرح درس ${title}.` (plus paraphrase) |
| `section` | `ماذا تعرف عن ${title}؟` (plus paraphrase) |
| `illustration` | `كيف أُمثّل ${title} هندسيًا؟` |
| other | `ماذا تعرف عن ${title}؟` (default) |

The total is capped at 50 (the cap also enforced in the SQL `INSERT`
loop and in the evaluation loop). This keeps the harness cheap while
still covering the whole book.

## استخدام (Usage)

### From another feature (via DI)

```ts
import { resolve } from "@/core/di/bootstrap";
import { TOKENS } from "@/core/di/tokens";
import type { IQaService } from "@/features/qa/core/qa.interface";

const qa = resolve<IQaService>(TOKENS.IQaService);
const res = await qa.runEvaluation(bookId);
console.log(`hit-rate@5 = ${res.hitRateAt5}, MRR = ${res.mrr}`);
```

### From a route handler (direct instantiation)

```ts
import { QaService } from "@/features/qa/domain/qa.service";
const service = new QaService();
const res = await service.regenerate(bookId);
```

This is the pattern used by `src/features/qa/api/qa/[id]/route.ts`.

## الميزة (Feature Flag)

The feature is **enabled by default** and depends on `ingestion` and
`search`. Disabling it disables only the QA harness — the rest of the
review/publish workflow continues to work.

```ts
qaManifest.defaultState = "maintenance";
```

## تطوير (Development)

* The 82-line `src/lib/qa.ts` is now a thin re-export shim. The
  actual implementation lives in
  [`QaService`](./domain/qa.service.ts) and
  [`QaRepository`](./data/qa.repository.ts).
* `cosine` is a pure function that assumes L2-normalized vectors
  (which is the case for Gemini's `text-embedding-004` output by
  default). If you switch to a non-normalized embedder, normalize
  the vectors first or replace the function.
* The `RETRIEVAL_QUERY` task type is hard-coded — change the
  `embeddingTask` field in the response if you switch the embedder.
* When adding a new question template, update the `templates` map in
  `qa.service.ts`. Templates are pure functions `(title) => string`.
