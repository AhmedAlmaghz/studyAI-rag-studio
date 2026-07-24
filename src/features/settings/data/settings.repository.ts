import { eq } from "drizzle-orm";
import { db } from "@/shared/db";
import { appSettings } from "@/shared/db/schema";

export class SettingsRepository {
  async loadAll(): Promise<Map<string, string>> {
    const values = new Map<string, string>();
    try {
      const rows = await db.select().from(appSettings);
      for (const row of rows) values.set(row.key, row.value);
    } catch {
      // The settings table may not be ready during first boot.
    }
    return values;
  }

  async upsert(key: string, value: string): Promise<void> {
    await db
      .insert(appSettings)
      .values({ key, value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      });
  }
}