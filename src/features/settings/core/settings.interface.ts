import type { AppSettings, BackendChoice, TestResult } from "./types";

export interface ISettingsService {
    load(): Promise<AppSettings>;
    save(settings: Partial<AppSettings>): Promise<void>;
    testBackend(): Promise<TestResult>;
    testGemini(): Promise<TestResult>;
}