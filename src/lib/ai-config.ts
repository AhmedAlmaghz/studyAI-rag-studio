/**
 * Runtime AI configuration (leaf module — no cycle).
 * The Gemini API key can be set from the Settings UI (persisted) or via env.
 * Changing the key forces ai.ts to rebuild the @google/genai client.
 */
let _apiKey: string | null = null;
let _llmModel: string | null = null;
let _clientVersion = 0; // bumped whenever the key changes so ai.ts rebuilds

/**
 * Default LLM model used for semantic enrichment. "gemini-2.5-flash" is the
 * conservative/correct model name (there is no real "gemini-3.5-flash" model).
 */
export const DEFAULT_LLM_MODEL = "gemini-2.5-flash";

export function setRuntimeGeminiKey(key: string | null): void {
  _apiKey = key;
  _clientVersion++;
}
export function setRuntimeLlmModel(model: string | null): void {
  _llmModel = model;
}

export function getGeminiApiKey(): string | null {
  const k = _apiKey ?? process.env.GEMINI_API_KEY;
  return k && k.trim() ? k.trim() : null;
}
export function getLlmModel(): string {
  return (_llmModel ?? process.env.GEMINI_LLM_MODEL ?? DEFAULT_LLM_MODEL).trim();
}
export function aiClientVersion(): number {
  return _clientVersion;
}
