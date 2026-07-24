/**
 * Re-export shim — the button now lives at
 * `@/features/review/ui/delete-book-button`. Importing from here keeps
 * any existing imports working while all real logic lives in the
 * feature module.
 */
export { default } from "@/features/review/ui/delete-book-button";
export { default as DeleteBookButton } from "@/features/review/ui/delete-book-button";
