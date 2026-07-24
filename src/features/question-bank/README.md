# Question Bank (بنك الأسئلة)

> Feature module for importing and managing ministerial question banks.

## Responsibility

Import ministerial question JSON files (subject + sections + questions), validate them with Zod, bulk-upsert them into the relational DB, and list/preview/delete them. This is a **leaf feature** — it has no dependencies on any other feature, only on shared infrastructure (`@/shared/db`, `@/shared/util/domain`).

## Public Interfaces

The feature exposes a single service contract in [`core/question-bank.interface.ts`](./core/question-bank.interface.ts):

```typescript
export interface IQuestionBankService {
  importJson(json: unknown, meta?: { countryId?: string; gradeId?: string }): Promise<ImportStats>;
  parseJson(jsonString: string): QuestionBankJson;
  list(filters?: QuestionBankFilters): Promise<QuestionDTO[]>;
  listBanks(): Promise<QuestionBankListItem[]>;
  listSections(subjectId: string): Promise<QuestionBankSectionDTO[]>;
  deleteSubject(subjectId: string): Promise<void>;
}
```

Other features may import **only** this interface, never the concrete `QuestionBankService`.

## Module Layout

| Path | Layer | Responsibility |
|------|-------|----------------|
| [`core/types.ts`](./core/types.ts) | Core | `QuestionBankJson`, `QuestionDTO`, `ImportStats`, `QuestionBankFilters`, list-item DTOs. |
| [`core/question-bank.interface.ts`](./core/question-bank.interface.ts) | Core | `IQuestionBankService` contract. |
| [`data/question-bank.repository.ts`](./data/question-bank.repository.ts) | Data | All Drizzle operations against `question_bank_*` tables. |
| [`domain/question-bank.service.ts`](./domain/question-bank.service.ts) | Domain | Zod schemas, catalog validation, import orchestration, read/delete helpers. |
| [`ui/question-bank-page.tsx`](./ui/question-bank-page.tsx) | UI | Client page: upload form, banks list, preview, delete. |
| [`api/question-bank.route.ts`](./api/question-bank.route.ts) | API | `GET` / `DELETE` handlers for `/api/question-bank`. |
| [`api/upload.route.ts`](./api/upload.route.ts) | API | `POST` handler for `/api/question-bank/upload`. |
| [`manifest.ts`](./manifest.ts) | Registration | Feature id, flag, routes, DI registration. |

## Dependencies

- `@/shared/db` — Drizzle client + `question_bank_*` schema tables.
- `@/shared/util/domain` — `SUBJECTS`, `GRADES`, `COUNTRIES` canonical catalogs (foreign-key validation before any DB write).
- `@/shared/ui/ui` — `Card`, `SectionTitle`, `Badge` primitives (UI only).

No dependency on `ingestion`, `search`, `review`, `qa`, `settings`, or `auth`.

## Feature Flag

- **Id:** `question-bank`
- **Env var:** `FEATURE_QUESTION_BANK`
- **Default state:** `enabled`
- **When disabled:** the nav entry is hidden and `/api/question-bank*` return 503. The feature is fully independent, so disabling it never affects the rest of the app.

## How to Use

### Import a question bank

```typescript
import type { IQuestionBankService } from "@/features/question-bank/core/question-bank.interface";
import { container, TOKENS } from "@/core";

const service = container.resolve<IQuestionBankService>(TOKENS.IQuestionBankService);
const stats = await service.importJson(jsonPayload, { countryId: "ye", gradeId: "g12_sc" });
```

### List banks / questions

```typescript
const banks = await service.listBanks();
const questions = await service.list({ subjectId: "subj_physics", limit: 1000 });
const sections = await service.listSections("subj_physics");
```

### Delete a bank

```typescript
await service.deleteSubject("subj_physics");
```

## Maintenance

- The Zod schemas (`QuestionJsonSchema`, `SectionJsonSchema`, `QuestionBankJsonSchema`) are the single source of truth for the accepted JSON shape. Update them when the file format evolves.
- The import runs in a single Drizzle transaction; the repository methods accept an optional `tx` client so the service can wrap subject + sections + questions atomically.
- `computeStats()` derives `byDifficulty` / `byYear` from the parsed payload (no extra DB round-trip).

## Development

- Add new read queries to `QuestionBankRepository`, expose them through `IQuestionBankService`, and implement in `QuestionBankService`.
- Keep the UI page thin — it talks only to `/api/question-bank*`, never to the service directly.
- Co-locate tests in `domain/__tests__/question-bank.service.test.ts`.

## Enable / Disable

Set the env var to flip the flag without code changes:

```bash
# disable
FEATURE_QUESTION_BANK=disabled
# maintenance (read-only)
FEATURE_QUESTION_BANK=maintenance
# enabled (default)
FEATURE_QUESTION_BANK=enabled