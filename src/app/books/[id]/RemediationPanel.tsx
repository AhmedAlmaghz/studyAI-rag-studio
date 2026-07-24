/**
 * Re-export shim — the remediation panel component now lives at
 * `@/features/review/ui/remediation-panel`. Importing from here keeps
 * any existing imports working while all real logic lives in the
 * feature module.
 */
export { default } from "@/features/review/ui/remediation-panel";
export { default as RemediationPanel } from "@/features/review/ui/remediation-panel";
