// Compatibility shim. The Settings feature implementation lives under src/features/settings.
export * from "@/features/settings/domain/settings.service";
export type {
  AppSettings,
  BackendChoice,
  SaveSettingsInput,
  TestResult,
} from "@/features/settings/core/types";
export type { ISettingsService } from "@/features/settings/core/settings.interface";
