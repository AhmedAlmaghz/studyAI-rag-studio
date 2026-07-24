# Curriculum Import (استيراد المناهج)

> Feature module for importing simplified Markdown curriculum files.

## Responsibility

Accept simplified Markdown curriculum files (YAML frontmatter + `# ` lesson headings), parse them into `CurriculumLesson[]`, validate the frontmatter, and persist them as a lightweight book + nodes + chunk record. This is a **leaf feature** — it has no dependencies on any other feature, only on shared infrastructure (`@/shared/db`, `@/shared/util/util`, `@/core/config/embedding.config`).

This is distinct from the full ingestion pipeline (`features/ingestion`): the curriculum import is a fast, single-file path that creates a draft book ready for review, without running Gemini enrichment or embedding.

## Public Interfaces

The feature exposes a single service contract in [`core/curriculum.interface.ts`](./core/curriculum.interface.ts):

```typescript
export interface ICurriculumService {
  parse(markdown: string): ParsedCurriculum;
  validate(input: ParsedCurriculum | string): ValidationResult;
  save(input: { filename: string; markdown: string }): Promise<CurriculumUploadResult>;
}
```

Other features may import **only** this interface, never the concrete `CurriculumService`.

## Module Layout

| Path | Layer | Responsibility |
|------|-------|----------------|
| [`core/types.ts`](./core/types.ts) | Core | `CurriculumFrontmatter`, `CurriculumLesson`, `ParsedCurriculum`, `ValidationResult`, `CurriculumUploadResult`. |
| [`core/curriculum.interface.ts`](./core/curriculum.interface.ts) | Core | `ICurriculumService` contract. |
| [`data/curriculum.repository.ts`](./data/curriculum.repository.ts) | Data | All Drizzle operations against `books`, `nodes`, `chunks`. |
| [`domain/curriculum.service.ts`](./domain/curriculum.service.ts) | Domain | Frontmatter parsing, lesson splitting, validation, save orchestration. |
| [`ui/curriculum-page.tsx`](./ui/curriculum-page.tsx) | UI | Client page: upload form, live preview, recent books list. |
| [`api/upload.route.ts`](./api/upload.route.ts) | API | `POST` handler for `/api/curriculum/upload`. |
| [`manifest.ts`](./manifest.ts) | Registration | Feature id, flag, routes, DI registration. |

## Dependencies

- `@/shared/db` — Drizzle client + `books`, `nodes`, `chunks` schema tables.
- `@/shared/util/util` — `uuid()` for new book/chunk ids.
- `@/core/config/embedding.config` — `EMBEDDING_SCHEMA_VERSION` stamped on nodes/chunks.
- `@/shared/util/domain` — `COUNTRIES`, `GRADES`, `SUBJECTS` (UI dropdowns only).
- `@/shared/ui/ui` — `Card`, `SectionTitle`, `Badge` primitives (UI only).
- `gray-matter` — YAML frontmatter parser.

No dependency on `ingestion`, `search`, `review`, `qa`, `settings`, `auth`, or `question-bank`.

## Feature Flag

- **Id:** `curriculum`
- **Env var:** `FEATURE_CURRICULUM`
- **Default state:** `enabled`
- **When disabled:** `/curriculum` shows a disabled placeholder and `/api/curriculum/upload` returns 503. Independent of ingestion; can be disabled separately.

## How to Use

### Parse and validate a file

```typescript
import type { ICurriculumService } from "@/features/curriculum/core/curriculum.interface";
import { container, TOKENS } from "@/core";

const service = container.resolve<ICurriculumService>(TOKENS.ICurriculumService);
const parsed = service.parse(markdown);
const validation = service.validate(parsed);
```

### Save a file (creates a draft book)

```typescript
const result = await service.save({ filename: "physics_g12_u1.md", markdown: raw });
// result.bookId, result.lessonsCount, result.version, result.warnings
```

## Maintenance

- The parser (`parseFrontmatter`, `splitLessons`, `parseCurriculumMarkdown`) is the single source of truth for the accepted Markdown shape. Update it when the file format evolves.
- `validateCurriculum` checks required frontmatter fields and warns on missing page numbers.
- The save flow is idempotent: re-importing the same unit bumps the book version and replaces its nodes/chunk.

## Development

- Add new read queries to `CurriculumRepository`, expose them through `ICurriculumService`, and implement in `CurriculumService`.
- Keep the UI page thin — it talks only to `/api/curriculum/upload` and `/api/books`, never to the service directly.
- Co-locate tests in `domain/__tests__/curriculum.service.test.ts`.

## Enable / Disable

Set the env var to flip the flag without code changes:

```bash
# disable
FEATURE_CURRICULUM=disabled
# maintenance (read-only)
FEATURE_CURRICULUM=maintenance
# enabled (default)
FEATURE_CURRICULUM=enabled