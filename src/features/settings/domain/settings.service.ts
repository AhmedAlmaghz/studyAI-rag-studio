import {
    getActiveBackendFlag,
    resetRepoCache,
    setActiveBackendFlag,
    type BackendChoice,
} from "@/shared/storage-runtime";
import {
    hasServiceAccountFile,
    readServiceAccountFile,
    resolveServiceAccount,
    setRuntimeServiceAccount,
    testFirebaseConnection,
    writeServiceAccountFile,
    type ServiceAccount,
} from "@/shared/ai/firebase";
import {
    DEFAULT_LLM_MODEL,
    getGeminiApiKey,
    getLlmModel,
    setRuntimeGeminiKey,
    setRuntimeLlmModel,
} from "@/shared/ai/ai-config";
import { probeGemini } from "@/shared/ai/gemini-probe";
import type { ISettingsService } from "../core/settings.interface";
import type {
    AppSettings,
    SaveSettingsInput,
    TestResult,
} from "../core/types";
import { SettingsRepository } from "../data/settings.repository";

const KEY_BACKEND = "active_backend";
const KEY_FIREBASE_SA = "firebase_sa_json";
const KEY_GEMINI_KEY = "gemini_api_key";
const KEY_GEMINI_LLM = "gemini_llm_model";

export class SettingsService implements ISettingsService {
    private cache = new Map<string, string>();
    private booted = false;
    private bootPromise: Promise<void> | null = null;

    constructor(private readonly repository: SettingsRepository = new SettingsRepository()) { }

    async initialize(): Promise<void> {
        if (this.booted) return;
        if (!this.bootPromise) {
            this.bootPromise = this.reload().then(() => {
                this.booted = true;
            });
        }
        await this.bootPromise;
    }

    async load(): Promise<AppSettings> {
        await this.initialize();
        return {
            activeBackend: getActiveBackendFlag(),
            firebaseSaJson: this.cache.get(KEY_FIREBASE_SA) || null,
            geminiApiKey: this.cache.get(KEY_GEMINI_KEY) || null,
            geminiLlmModel: this.cache.get(KEY_GEMINI_LLM) || getLlmModel() || DEFAULT_LLM_MODEL,
        };
    }

    async save(settings: Partial<AppSettings>): Promise<void> {
        await this.initialize();

        if (settings.activeBackend) {
            await this.repository.upsert(KEY_BACKEND, settings.activeBackend);
        }
        if (settings.firebaseSaJson !== undefined) {
            const value = settings.firebaseSaJson?.trim() ?? "";
            await this.repository.upsert(KEY_FIREBASE_SA, value);
            if (value) writeServiceAccountFile(value);
        }
        if (settings.geminiApiKey !== undefined) {
            await this.repository.upsert(KEY_GEMINI_KEY, settings.geminiApiKey?.trim() ?? "");
        }
        if (settings.geminiLlmModel !== undefined) {
            await this.repository.upsert(KEY_GEMINI_LLM, settings.geminiLlmModel?.trim() ?? "");
        }

        await this.reload();
    }

    async testBackend(firebaseSaJson?: string): Promise<TestResult> {
        await this.initialize();
        const source = firebaseSaJson ?? this.getFirebaseSaJson() ?? "";
        if (source.trim()) {
            const account = normalizeServiceAccount(source);
            if ("error" in account) return { ok: false, error: account.error };
            setRuntimeServiceAccount(account);
        }
        return testFirebaseConnection();
    }

    async testGemini(apiKey?: string): Promise<TestResult> {
        await this.initialize();
        const key = (apiKey ?? this.cache.get(KEY_GEMINI_KEY) ?? getGeminiApiKey() ?? "").trim();
        if (!key) {
            return {
                ok: false,
                error: "لم يُدخل مفتاح. اكتب مفتاح Gemini API أو احفظ المفتاح الموجود أولاً.",
            };
        }

        const probe = await probeGemini(key);
        if (probe.embeddingOk) await this.save({ geminiApiKey: key });

        return {
            ok: probe.embeddingOk,
            error: probe.error ?? undefined,
            diagnostics: {
                keyValid: probe.keyValid,
                modelsCount: probe.modelsCount,
                embeddingModels: probe.embeddingModels,
                embedding2Available: probe.embedding2Available,
                embeddingDims: probe.embeddingDims,
                statusCode: probe.statusCode,
            },
            message: probe.embeddingOk
                ? `✅ اتصال ناجح — gemini-embedding-2 أعاد متجهاً بـ ${probe.embeddingDims} بُعداً، وتم حفظ المفتاح وتفعيل الذكاء الاصطناعي.`
                : null,
        };
    }

    getActiveBackend(): BackendChoice {
        return getActiveBackendFlag();
    }

    getFirebaseSaJson(): string | null {
        return this.cache.get(KEY_FIREBASE_SA) || null;
    }

    getResolvedServiceAccount(): ServiceAccount | null {
        return resolveServiceAccount();
    }

    getGeminiKeyMasked(): { set: boolean; preview: string | null } {
        const key = this.cache.get(KEY_GEMINI_KEY) || process.env.GEMINI_API_KEY || "";
        if (!key) return { set: false, preview: null };
        return { set: true, preview: `${key.slice(0, 6)}••••${key.slice(-4)}` };
    }

    async describe() {
        await this.initialize();
        return {
            activeBackend: getActiveBackendFlag(),
            firebaseConfigured: resolveServiceAccount() !== null,
            hasSettingsJson: !!this.getFirebaseSaJson(),
            hasFile: hasServiceAccountFile(),
            fileProjectId: readServiceAccountFile()?.projectId ?? null,
            hasEnvFirebase: !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON || !!(
                process.env.FIREBASE_PROJECT_ID &&
                process.env.FIREBASE_CLIENT_EMAIL &&
                process.env.FIREBASE_PRIVATE_KEY
            ),
        };
    }

    private async reload(): Promise<void> {
        this.cache = await this.repository.loadAll();
        this.applyToRuntime();
    }

    private applyToRuntime(): void {
        const backend = (this.cache.get(KEY_BACKEND) as BackendChoice) || "firestore";
        setActiveBackendFlag(backend);

        const serviceAccountJson = this.cache.get(KEY_FIREBASE_SA);
        setRuntimeServiceAccount(serviceAccountJson ? normalizeServiceAccountOrNull(serviceAccountJson) : null);
        setRuntimeGeminiKey(this.cache.get(KEY_GEMINI_KEY) || null);
        setRuntimeLlmModel(this.cache.get(KEY_GEMINI_LLM) || null);
        resetRepoCache();
    }
}

function normalizeServiceAccount(json: string): ServiceAccount | { error: string } {
    try {
        const parsed = JSON.parse(json) as {
            project_id?: string;
            projectId?: string;
            client_email?: string;
            clientEmail?: string;
            private_key?: string;
            privateKey?: string;
        };
        const projectId = parsed.project_id ?? parsed.projectId;
        const clientEmail = parsed.client_email ?? parsed.clientEmail;
        const privateKey = parsed.private_key ?? parsed.privateKey;
        if (!projectId || !clientEmail || !privateKey) {
            return {
                error: "الملف ناقص (project_id / client_email / private_key). تأكد أنه ملف المفتاح من Firebase.",
            };
        }
        return { projectId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") };
    } catch {
        return { error: "صيغة JSON غير صالحة" };
    }
}

function normalizeServiceAccountOrNull(json: string): ServiceAccount | null {
    const result = normalizeServiceAccount(json);
    return "error" in result ? null : result;
}

const settingsService = new SettingsService();
await settingsService.initialize();

export const settingsReady = true;
export const getActiveBackend = (): BackendChoice => settingsService.getActiveBackend();
export const getFirebaseSaJson = (): string | null => settingsService.getFirebaseSaJson();
export const getResolvedServiceAccount = (): ServiceAccount | null => settingsService.getResolvedServiceAccount();
export const getGeminiKeyMasked = () => settingsService.getGeminiKeyMasked();
export const describeSettings = () => settingsService.describe();
export const loadSettings = () => settingsService.load();
export const saveSettings = (input: SaveSettingsInput) => settingsService.save(input);
export const testFirebaseConnectionFromSettings = (firebaseSaJson?: string) =>
    settingsService.testBackend(firebaseSaJson);
export const probeGeminiFromSettings = (apiKey?: string) => settingsService.testGemini(apiKey);
