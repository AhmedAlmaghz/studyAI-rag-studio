/**
 * Re-export shim — the review tree component now lives at
 * `@/features/review/ui/review-tree`. Importing from here keeps any
 * existing imports working while all real logic lives in the feature
 * module.
 */
export { default } from "@/features/review/ui/review-tree";
export { default as ReviewTree } from "@/features/review/ui/review-tree";
