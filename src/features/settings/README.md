# Configuration & Settings (الإعدادات)

> Feature module for persisting and applying administrative runtime settings.

## Responsibility

The Settings feature persists the active storage backend, Firebase service-account JSON, Gemini API key, and Gemini LLM model in the `app_settings` table. It applies saved values immediately to shared runtime adapters, tests Firebase connectivity, and probes Gemini embedding availability.

Settings are server-only. Credentials are never sent to the browser except for a masked Gemini key preview and non-sensitive status fields.

## Public Interface

The public contract is [`core/settings.interface.ts`](./core/settings.interface.ts):

```typescript
export interface ISettingsService {
  load(): Promise<AppSettings>;
  save(settings: Partial<AppSettings>): Promise<void>;
  testBackend(): Promise<TestResult>;
  testGemini(): Promise<TestResult>;
}
```

The concrete implementation is [`domain/settings.service.ts`](./domain/settings.service.ts). Cross-feature callers should depend on `ISettingsService` rather than the concrete class.

## Module Layout

| Path | Layer | Responsibility |
|------|-------|----------------|
| [`core/types.ts`](./core/types.ts) | Core | `AppSettings`, `BackendChoice`, `TestResult`, save input types. |
| [`core/settings.interface.ts`](./core/settings.interface.ts) | Core | `ISettingsService` public contract. |
| [`data/settings.repository.ts`](./data/settings.repository.ts) | Data | Reads and upserts `app_settings` rows. |
| [`domain/settings.service.ts`](./domain/settings.service.ts) | Domain | Boot loading, persistence orchestration, runtime application, Firebase/Gemini tests. |
| [`ui/settings-page.tsx`](./ui/settings-page.tsx) | UI | Server settings page. |
| [`ui/settings-form.tsx`](./ui/settings-form.tsx) | UI | Client-side settings form and diagnostics controls. |
| [`api/settings.route.ts`](./api/settings.route.ts) | API | `GET` and `PUT` settings endpoints. |
| [`api/test.route.ts`](./api/test.route.ts) | API | Firebase connectivity test endpoint. |
| [`api/test-gemini.route.ts`](./api/test-gemini.route.ts) | API | Gemini embedding probe endpoint. |
| [`manifest.ts`](./manifest.ts) | Registration | Feature flag, routes, and DI registration. |

## Dependencies

- [`@/shared/db`](../../shared/db/index.ts) — SQL connection and `app_settings` schema.
- [`@/shared/storage-runtime`](../../shared/storage-runtime.ts) — active backend flag and repository cache reset.
- [`@/shared/ai/firebase`](../../shared/ai/firebase.ts) — service-account resolution, runtime credentials, Firebase test.
- [`@/shared/ai/ai-config`](../../shared/ai/ai-config.ts) — runtime Gemini key/model.
- [`@/shared/ai/gemini-probe`](../../shared/ai/gemini-probe.ts) — diagnostic Gemini embedding call.
- [`@/shared/ui/ui`](../../shared/ui/ui.tsx) — shared UI primitives.

The feature has no dependency on another feature's domain or data internals. Shared runtime adapters remain usable during boot even if the Settings UI flag is disabled.

## Feature Flag

- **Id:** `settings`
- **Environment variable:** `FEATURE_SETTINGS`
- **Default:** `enabled`
- **Routes:** `/settings`, `/api/settings`, `/api/settings/test`, `/api/settings/test-gemini`

When disabled, the settings page and mutation/test routes should be blocked by the feature-aware middleware or render a disabled placeholder. Runtime settings loaded during application boot continue to apply because storage and AI configuration are shared infrastructure concerns.

## Usage

### Through DI

```typescript
import type { ISettingsService } from "@/features/settings/core/settings.interface";
import { container, TOKENS } from "@/core";

const settings = container.resolve<ISettingsService>(TOKENS.ISettingsService);
await settings.save({ activeBackend: "firestore" });
const current = await settings.load();
```

### HTTP endpoints

- `GET /api/settings` returns the active backend, SQL dialect, Firebase status, and safe environment hints.
- `PUT /api/settings` accepts `activeBackend`, `firebaseSaJson`, `geminiApiKey`, and `geminiLlmModel`.
- `POST /api/settings/test` validates Firebase credentials and performs a lightweight Firestore read.
- `POST /api/settings/test-gemini` probes the supplied Gemini API key and persists it only after a successful embedding call.

## Runtime Behavior

On initialization, [`SettingsService`](./domain/settings.service.ts) loads all rows from `app_settings`. It then:

1. Applies the active backend to `@/shared/storage-runtime`.
2. Applies the normalized Firebase service account to the shared Firebase adapter.
3. Applies the Gemini API key and LLM model to shared AI runtime configuration.
4. Clears the shared repository cache so subsequent operations use the new backend.

Saving settings reloads the DB-backed cache and repeats these steps. Firebase JSON is also written to the configured service-account file when possible, preserving the existing boot behavior.

## Maintenance

- Keep setting keys centralized in `settings.service.ts`.
- Never return raw Firebase credentials or a full Gemini key from an API route.
- If a new setting is added, update `AppSettings`, `SaveSettingsInput`, repository persistence, runtime application, the API payload type, and the form.
- Preserve the fallback order for Firebase: runtime settings → downloaded JSON file → environment variables.
- Keep `settings.service.ts` server-only; do not import it into client components.

## Development

- Add pure parsing/normalization tests beside the domain service.
- Mock [`SettingsRepository`](./data/settings.repository.ts), Firebase, and Gemini probe in service tests; do not require live credentials.
- Verify backend switching resets the repository cache.
- Verify invalid Firebase JSON is rejected before runtime credentials are changed.
- Run `npx tsc --noEmit` after changes.

## Enable / Disable

```bash
# enabled (default)
FEATURE_SETTINGS=enabled

# disable UI and settings endpoints
FEATURE_SETTINGS=disabled

# maintenance mode (read-only policy enforced by middleware)
FEATURE_SETTINGS=maintenance
```

Disabling the feature does not erase persisted values and does not stop boot-time application of settings. Re-enable it to manage the saved configuration through the UI.
