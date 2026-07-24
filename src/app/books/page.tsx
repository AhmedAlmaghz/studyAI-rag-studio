/**
 * Re-export shim — the books list page now lives at
 * `@/features/review/ui/books-list-page`. Importing from here keeps
 * the App Router route mounted at `/books` while all real logic
 * lives in the feature module.
 */
export { default } from "@/features/review/ui/books-list-page";
export { default as BooksListPage } from "@/features/review/ui/books-list-page";
