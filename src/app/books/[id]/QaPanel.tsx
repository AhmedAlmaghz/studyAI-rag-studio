/**
 * Re-export shim — the QA panel component now lives at
 * `@/features/qa/ui/qa-panel`. Importing from here keeps any existing
 * imports working while all real logic lives in the feature module.
 */
export { default } from "@/features/qa/ui/qa-panel";
export { default as QaPanel } from "@/features/qa/ui/qa-panel";
