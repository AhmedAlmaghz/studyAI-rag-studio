export type BackendChoice = "firestore" | "postgres" | "sqlite";

export interface AppSettings {
  activeBackend: BackendChoice;
  firebaseSaJson: string | null;
  geminiApiKey: string | null;
  geminiLlmModel: string | null;
}

export interface TestResult {
  ok: boolean;
  error?: string;
  projectId?: string;
  message?: string | null;
  diagnostics?: {
    keyValid: boolean;
    modelsCount: number;
    embeddingModels: string[];
    embedding2Available: boolean;
    embeddingDims: number | null;
    statusCode?: number | null;
  };
  [key: string]: unknown;
}

export interface SaveSettingsInput {
  activeBackend?: BackendChoice;
  firebaseSaJson?: string | null;
  geminiApiKey?: string | null;
  geminiLlmModel?: string | null;
}