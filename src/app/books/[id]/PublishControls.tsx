/**
 * Re-export shim — the publish controls component now lives at
 * `@/features/review/ui/publish-controls`. Importing from here keeps
 * any existing imports working while all real logic lives in the
 * feature module.
 */
export { default } from "@/features/review/ui/publish-controls";
export { default as PublishControls } from "@/features/review/ui/publish-controls";
