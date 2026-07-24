# دليل إضافة ميزة جديدة — Adding a New Feature

> خطوة بخطوة لإضافة وحدة جديدة إلى النظام، من التخطيط إلى النشر. مثال حي: **`analytics`** — ميزة لوحة تحليلات.
>
> Step-by-step guide to add a new module, from planning to deployment. Live example: **`analytics`** — a usage-analytics dashboard.

> اقرأ أولاً: [`docs/STRUCTURE.md`](STRUCTURE.md) (البنية) و [`docs/QUICK_START.md`](QUICK_START.md) (التشغيل).

---

## 0. متى تضيف ميزة جديدة؟ (When to add a feature)

أضف وحدة جديدة **فقط** إذا تحققت **كل** الشروط:

- [ ] المسؤولية قابلة للوصف بجملة واحدة ("الميزة X تفعل Y").
- [ ] تملك صفحات UI خاصة بها (أو routes API فقط — مثل jobs).
- [ ] تحتاج تبعيات مميزة (DI tokens، service، repository).
- [ ] قابلة للتعطيل بشكل مستقل عن البقية.
- [ ] تستحق `README.md` خاص بها.

> **خلاف ذلك:** أضف صفحة/endpoint داخل الميزة القائمة الأكثر صلة.

---

## 1. نظرة على المثال (Example: `analytics`)

سنبني ميزة **`analytics`** تجمع إحصاءات الاستخدام وتعرضها على `/analytics`، مع jobs دورية تكتب إلى DB.

**خطوط عامة:**

```
analytics/
├── core/
│   ├── types.ts              # AnalyticsEvent, AnalyticsSummary
│   └── analytics.interface.ts # IAnalyticsService
├── data/
│   └── analytics.repository.ts
├── domain/
│   └── analytics.service.ts
├── api/
│   ├── track.route.ts        # POST /api/analytics/track
│   └── summary.route.ts      # GET  /api/analytics/summary
├── ui/
│   └── analytics-page.tsx    # /analytics
├── manifest.ts
└── README.md
```

---

## 2. الخطوة 1: اختر الـ ID والـ routes

اختر معرّفاً فريداً وقصيراً. الـ ID:

- `kebab-case` بدون بادئة.
- يُطابق اسم المجلد.
- **لا تستخدم** `storage`/`auth`/`settings` لأنها محجوزة.

```bash
# ضع اسم الميزة في FEATURE_<ID>
FEATURE_ANALYTICS=enabled
```

---

## 3. الخطوة 2: هيكل المجلدات (Scaffold)

```bash
# من جذر المشروع
mkdir -p src/features/analytics/{core,data,domain,api,ui}
```

ثم أنشئ الملفات التالية:

```
src/features/analytics/
├── core/
│   ├── types.ts
│   └── analytics.interface.ts
├── data/
│   └── analytics.repository.ts
├── domain/
│   └── analytics.service.ts
├── api/
│   ├── track.route.ts
│   └── summary.route.ts
├── ui/
│   └── analytics-page.tsx
├── manifest.ts
└── README.md
```

---

## 4. الخطوة 3: عرّف الـ Types والـ Interface في `core/`

### [`core/types.ts`](src/features/analytics/core/types.ts)

```typescript
import { z } from "zod";

export const AnalyticsEventTypeSchema = z.enum([
  "page_view",
  "search",
  "book_published",
  "qa_run",
]);
export type AnalyticsEventType = z.infer<typeof AnalyticsEventTypeSchema>;

export const AnalyticsEventSchema = z.object({
  id: z.string().uuid(),
  type: AnalyticsEventTypeSchema,
  userId: z.string().optional(),
  bookId: z.string().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
  occurredAt: z.string().datetime(),
});
export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;

export interface AnalyticsSummary {
  totalEvents: number;
  byType: Record<AnalyticsEventType, number>;
  lastUpdated: string;
}
```

### [`core/analytics.interface.ts`](src/features/analytics/core/analytics.interface.ts)

```typescript
import type { AnalyticsEvent, AnalyticsSummary } from "./types";

export interface IAnalyticsService {
  track(event: Omit<AnalyticsEvent, "id" | "occurredAt">): Promise<void>;
  summary(range?: { from: string; to: string }): Promise<AnalyticsSummary>;
}
```

> **القاعدة:** `core/` خالص — لا imports من `data/` أو `domain/`.

---

## 5. الخطوة 4: الـ Repository في `data/`

### [`data/analytics.repository.ts`](src/features/analytics/data/analytics.repository.ts)

```typescript
import { getDb } from "@/shared/db";
import { analyticsEvents } from "@/shared/db/schema";  // أضف الجدول هنا
import type { AnalyticsEvent } from "../core/types";

export class AnalyticsRepository {
  async insert(event: AnalyticsEvent): Promise<void> {
    await getDb().insert(analyticsEvents).values(event);
  }

  async countByType(range?: { from: string; to: string }): Promise<Record<string, number>> {
    // ... استعلام Drizzle
    return {};
  }
}
```

> **القاعدة:** `data/` لا يحتوي منطق عمل. إذا احتجت `if`, فهو لـ `domain/`.

### أضف الجدول إلى Drizzle schema

في [`src/shared/db/schema.sqlite.ts`](src/shared/db/schema.sqlite.ts) (و `schema.pg.ts`):

```typescript
export const analyticsEvents = sqliteTable("analytics_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  userId: text("user_id"),
  bookId: text("book_id"),
  meta: text("meta", { mode: "json" }).$type<Record<string, unknown>>(),
  occurredAt: text("occurred_at").notNull(),
});
```

> لمزامنة الإنتاج: `npx drizzle-kit push`.

---

## 6. الخطوة 5: الـ Service في `domain/`

### [`domain/analytics.service.ts`](src/features/analytics/domain/analytics.service.ts)

```typescript
import { featureFlagRegistry } from "@/core/feature-flags/registry";
import { logger } from "@/core/logger/logger";
import { uuid } from "@/shared/util/util";
import type { AnalyticsEvent, AnalyticsSummary } from "../core/types";
import type { IAnalyticsService } from "../core/analytics.interface";
import { AnalyticsRepository } from "../data/analytics.repository";

export class AnalyticsService implements IAnalyticsService {
  constructor(private readonly repo: AnalyticsRepository) {}

  async track(input: Omit<AnalyticsEvent, "id" | "occurredAt">): Promise<void> {
    if (!featureFlagRegistry.isEnabled("analytics")) return;

    const event: AnalyticsEvent = {
      ...input,
      id: uuid(),
      occurredAt: new Date().toISOString(),
    };
    await this.repo.insert(event);
    logger.info("analytics event tracked", { type: event.type });
  }

  async summary(range?: { from: string; to: string }): Promise<AnalyticsSummary> {
    const byType = await this.repo.countByType(range);
    return {
      totalEvents: Object.values(byType).reduce((a, b) => a + b, 0),
      byType: byType as AnalyticsSummary["byType"],
      lastUpdated: new Date().toISOString(),
    };
  }
}
```

> **القاعدة:** `domain/` يحل التبعيات من `core/` و `shared/`، ويستخدم `data/` الخاص به. لا يستورد من ميزة أخرى إلا عبر واجهة.

---

## 7. الخطوة 6: الواجهة في `ui/`

### [`ui/analytics-page.tsx`](src/features/analytics/ui/analytics-page.tsx)

```typescript
"use client";

import { useEffect, useState } from "react";
import { Card, SectionTitle } from "@/shared/ui/ui";
import type { AnalyticsSummary } from "../core/types";

export function AnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    fetch("/api/analytics/summary")
      .then((r) => r.json())
      .then(setSummary);
  }, []);

  if (!summary) return <Card>جاري التحميل…</Card>;

  return (
    <div dir="rtl" className="p-6 space-y-4">
      <SectionTitle>إحصاءات الاستخدام</SectionTitle>
      <Card>
        <div>إجمالي الأحداث: {summary.totalEvents}</div>
        <ul>
          {Object.entries(summary.byType).map(([k, v]) => (
            <li key={k}>{k}: {v}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
```

> **القاعدة:** مكونات React هنا فقط. الـ fetching عبر `/api/...` (server-side service).

---

## 8. الخطوة 7: الـ API routes

### [`api/track.route.ts`](src/features/analytics/api/track.route.ts)

```typescript
import { container, TOKENS, featureFlagRegistry } from "@/core";
import type { IAnalyticsService } from "../core/analytics.interface";

export async function POST(req: Request) {
  if (!featureFlagRegistry.isEnabled("analytics")) {
    return new Response("Feature disabled", { status: 503 });
  }

  const body = await req.json();
  const service = container.resolve<IAnalyticsService>(TOKENS.IAnalyticsService);
  await service.track(body);

  return new Response(null, { status: 204 });
}
```

### [`api/summary.route.ts`](src/features/analytics/api/summary.route.ts)

```typescript
import { container, TOKENS, featureFlagRegistry } from "@/core";
import type { IAnalyticsService } from "../core/analytics.interface";

export async function GET(req: Request) {
  if (!featureFlagRegistry.isEnabled("analytics")) {
    return new Response("Feature disabled", { status: 503 });
  }

  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;

  const service = container.resolve<IAnalyticsService>(TOKENS.IAnalyticsService);
  const summary = await service.summary(from && to ? { from, to } : undefined);

  return Response.json(summary);
}
```

> **القاعدة:** كل route handler رفيع — حل service + استدعاء method + return. لا منطق.

---

## 9. الخطوة 8: `manifest.ts`

### [`manifest.ts`](src/features/analytics/manifest.ts)

```typescript
/**
 * Analytics — Feature manifest.
 *
 * Tracks user-facing events and exposes a summary endpoint for
 * the studio dashboard. No soft dependency on other features.
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { TOKENS } from "@/core/di/tokens";
import { AnalyticsService } from "./domain/analytics.service";
import { AnalyticsRepository } from "./data/analytics.repository";

export const analyticsManifest: FeatureManifest = {
  id: "analytics",
  name: "إحصاءات الاستخدام",
  description: "تتبع أحداث الاستخدام وعرض ملخص في لوحة الإدارة.",
  defaultState: "enabled",
  routes: ["/analytics"],
  apiRoutes: ["/api/analytics/track", "/api/analytics/summary"],
  dependsOn: [],
  register: (c) => {
    c.register(TOKENS.IAnalyticsService, () => {
      const repo = new AnalyticsRepository();
      return new AnalyticsService(repo);
    });
  },
};
```

> تأكد من إضافة `"analytics"` إلى [`FeatureId`](src/core/feature-flags/types.ts:1) في `types.ts`.

---

## 10. الخطوة 9: DI Token

في [`src/core/di/tokens.ts`](src/core/di/tokens.ts):

```typescript
export const TOKENS = {
  // ...existing tokens
  IAnalyticsService: Symbol("IAnalyticsService"),
  AnalyticsRepository: Symbol("AnalyticsRepository"),  // اختياري
} as const;
```

---

## 11. الخطوة 10: تسجيل مركزي

### في [`src/core/feature-flags/manifests.ts`](src/core/feature-flags/manifests.ts)

أضف import + ضعه في الترتيب الـ topological الصحيح:

```typescript
import { analyticsManifest } from "@/features/analytics/manifest";

export const allFeatureManifests = [
  // ... (الأوراق أولاً)
  analyticsManifest,   // leaf — depends on no other features
] as const;
```

> ضع الميزة **مباشرة قبل** أي ميزة تعتمد عليها.

### أضف `FeatureId` في [`src/core/feature-flags/types.ts`](src/core/feature-flags/types.ts)

```typescript
export type FeatureId =
  | "ingestion"
  | "storage"
  | "search"
  | "review"
  | "qa"
  | "question-bank"
  | "curriculum"
  | "settings"
  | "auth"
  | "analytics";   // ← جديد
```

### أضف `FEATURE_ANALYTICS` في [`src/core/config/env.ts`](src/core/config/env.ts)

```typescript
FEATURE_ANALYTICS: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
```

---

## 12. الخطوة 11: `.env.example`

في [`.env.example`](.env.example):

```bash
# ── Analytics ────────────────────────────────────────────────────────
# FEATURE_ANALYTICS=enabled
```

---

## 13. الخطوة 12: Next.js routes (رفيعة)

### صفحة [`src/app/analytics/page.tsx`](src/app/analytics/page.tsx)

```typescript
import { AnalyticsPage } from "@/features/analytics/ui/analytics-page";

export default function Page() {
  return <AnalyticsPage />;
}
```

### ربط API routes

أنشئ wrappers رفيعة في [`src/app/api/analytics/`](src/app/api/analytics/):

```typescript
// src/app/api/analytics/summary/route.ts
export { GET } from "@/features/analytics/api/summary.route";
```

> **أو** استدعِ الـ service مباشرة من الـ wrapper دون طبقة إضافية.

---

## 14. الخطوة 13: README للميزة

### [`src/features/analytics/README.md`](src/features/analytics/README.md)

```markdown
# Analytics (إحصاءات الاستخدام)

> **Feature ID:** `analytics` • **Default state:** `enabled`

## المسؤولية
تتبع أحداث الاستخدام وعرض ملخص في لوحة الإدارة.

## الواجهات العامة
| Token / Export | Purpose |
|---|---|
| `IAnalyticsService` | `track`, `summary` |
| `AnalyticsService` | Concrete implementation |
| `AnalyticsRepository` | Drizzle operations |
| `AnalyticsEvent`, `AnalyticsSummary` | Public types |

## المسارات
- `GET  /analytics` — لوحة الإحصاءات
- `POST /api/analytics/track` — تسجيل حدث
- `GET  /api/analytics/summary` — جلب الملخص

## التبعيات
- `@/shared/db` — جدول `analytics_events`
- `@/shared/util` — `uuid()`
- لا يعتمد على أي ميزة أخرى.

## التشغيل
`FEATURE_ANALYTICS=enabled` (افتراضي).

## التطوير
- أضف نوع حدث جديد في `AnalyticsEventTypeSchema`.
- أضف أعمدة جديدة عبر migration Drizzle.
- زد tests في `domain/__tests__/analytics.service.test.ts`.
```

---

## 15. الخطوة 14: الاختبار

### 14.1 Typecheck

```bash
npm run typecheck
```

### 14.2 Lint

```bash
npm run lint
```

### 14.3 Build

```bash
npm run build
```

### 14.4 يدوياً

```bash
npm run dev
# افتح:
#   http://localhost:3000/analytics
#   http://localhost:3000/api/analytics/summary
#   curl -X POST http://localhost:3000/api/analytics/track \
#        -H "Content-Type: application/json" \
#        -d '{"type":"page_view","userId":"u1"}'
```

### 14.5 تعطيل/إعادة تفعيل

```bash
# .env.local
FEATURE_ANALYTICS=disabled
# أعد تشغيل dev
# → /analytics يصبح 404 و /api/analytics/* يصبح 503
```

### 14.6 وحدات (اختياري)

أنشئ اختبارات وحدة في `src/features/analytics/domain/__tests__/`:

```typescript
// analytics.service.test.ts
import { describe, it, expect, vi } from "vitest";
import { AnalyticsService } from "../analytics.service";

describe("AnalyticsService", () => {
  it("tracks an event with generated id and timestamp", async () => {
    const repo = { insert: vi.fn() } as any;
    const svc = new AnalyticsService(repo);
    await svc.track({ type: "page_view" });
    expect(repo.insert).toHaveBeenCalledOnce();
    const ev = repo.insert.mock.calls[0][0];
    expect(ev.id).toBeDefined();
    expect(ev.occurredAt).toBeDefined();
  });
});
```

---

## 16. الخطوة 15: قائمة المراجعة النهائية (Final Checklist)

قبل فتح PR:

- [ ] `src/features/<name>/` يحتوي `core/`, `data/`, `domain/`, `ui/`, `api/`, `manifest.ts`, `README.md`
- [ ] `IXxxService` معرّف في `core/*interface.ts`
- [ ] `manifest.ts` يصرّح `id`, `routes`, `apiRoutes`, `dependsOn`, `register`
- [ ] `IXxxService` مضاف إلى `TOKENS` في [`src/core/di/tokens.ts`](src/core/di/tokens.ts)
- [ ] `manifest` مضاف إلى `allFeatureManifests` في [`manifests.ts`](src/core/feature-flags/manifests.ts)
- [ ] `"<id>"` مضاف إلى `FeatureId` في [`types.ts`](src/core/feature-flags/types.ts)
- [ ] `FEATURE_<ID>` مضاف إلى [`env.ts`](src/core/config/env.ts)
- [ ] `FEATURE_<ID>` مضاف إلى [`.env.example`](.env.example)
- [ ] جداول Drizzle الجديدة في `schema.sqlite.ts` و `schema.pg.ts`
- [ ] `npx drizzle-kit push` للـ sync (إن وُجدت جداول)
- [ ] صفحات Next.js في `src/app/<route>/page.tsx` (رفيعة)
- [ ] `npm run typecheck` يمر
- [ ] `npm run lint` يمر
- [ ] `npm run build` يمر
- [ ] الميزة معطّلة افتراضياً تعمل (404/503 بدون كسر التطبيق)
- [ ] README للميزة محدّث

---

## 17. النشر (Deployment)

1. **مستوى env:** ضع `FEATURE_<ID>=enabled` في secrets البيئة.
2. **مستوى DB:** إن كانت الجداول جديدة، شغّل migrations:
   ```bash
   npx drizzle-kit push
   ```
3. **مستوى الـ middleware:** الـ [`src/middleware.ts`](src/middleware.ts) يستخدم `featureFlagRegistry.blockedRoutes()` تلقائياً، فلا حاجة لتعديله.
4. **Roll-out تدريجي:** ابدأ بـ `FEATURE_<ID>=maintenance` (read-only)، ثم `enabled`، ثم راقب.
5. **Rollback:** `FEATURE_<ID>=disabled` فوراً، ثم hot-reload التطبيق.

---

## 18. أنماط متقدمة (Advanced Patterns)

### 18.1 ميزة معتمدة على أخرى

```typescript
// في manifest.ts
export const myFeature: FeatureManifest = {
  id: "my-feature",
  // ...
  dependsOn: ["ingestion"],   // ← يضمن أن ingestion مفعّلة أولاً
  register: (c) => {
    // حل خدمة الميزة المعتمدة
    const ingestion = c.resolve<IIngestionService>(TOKENS.IIngestionService);
    c.register(TOKENS.IMyService, () => new MyService(ingestion));
  },
};
```

### 18.2 Background job (مثل storage-admin)

```typescript
// manifest.ts
export const jobsFeature: FeatureManifest = {
  id: "jobs",
  routes: [],                  // لا UI
  apiRoutes: ["/api/jobs/..."],
  register: (c) => { /* ... */ },
};

// يُستدعى من cron أو Cloud Task:
//   POST /api/jobs/drift
//   Authorization: Bearer <CRON_SECRET>
```

### 18.3 Edge-safe feature (مثل auth)

انظر [`src/features/auth/`](src/features/auth/) — يستخدم primitives لا تعتمد على Node API، حتى يعمل في [`src/middleware.ts`](src/middleware.ts).

---

## 19. قائمة الأخطاء الشائعة (Common Pitfalls)

| ❌ الخطأ | ✅ الصواب |
|---|---|
| استيراد `domain/` من ميزة أخرى | استورد `IXxxService` من `core/` |
| وضع منطق في `data/` | انقله إلى `domain/` |
| استدعاء DB مباشرة من `ui/` | استدعِ route handler في `api/` |
| نسيان تسجيل الميزة في `manifests.ts` | السطر مطلوب وإلا الميزة لن تُسجَّل في DI |
| نسيان إضافة `"<id>"` إلى `FeatureId` | TypeScript سيشتكي فوراً |
| `routes: ["/api/..."]` بدل `apiRoutes` | استخدم `apiRoutes` للمسارات التي تبدأ بـ `/api/` |
| تكرار قيمة في `dependsOn` | لا حلقات — استخدم `tsc` + `madge` لكشفها |

---

تهانينا! 🎉 ميزة `analytics` جاهزة. أنت الآن تعرف كيف تضيف أي ميزة جديدة إلى النظام في أقل من ساعة، مع احترام كامل لاتجاه التبعيات وقواعد الاستيراد.
