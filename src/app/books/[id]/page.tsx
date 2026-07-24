/**
 * Re-export shim — the book detail page now lives at
 * `@/features/review/ui/book-detail-page`. Importing from here keeps
 * the App Router route mounted at `/books/[id]` while all real logic
 * lives in the feature module.
 */
export { default } from "@/features/review/ui/book-detail-page";
export { default as BookDetailPage } from "@/features/review/ui/book-detail-page";
