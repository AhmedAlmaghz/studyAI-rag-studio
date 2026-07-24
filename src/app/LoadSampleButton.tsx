/**
 * Re-export shim — the button now lives at
 * `@/features/ingestion/ui/load-sample-button`. Importing from here keeps
 * any existing imports working while all real logic lives in the
 * feature module.
 */
export { default } from "@/features/ingestion/ui/load-sample-button";
export { default as LoadSampleButton } from "@/features/ingestion/ui/load-sample-button";
