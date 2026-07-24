/**
 * Re-export shim — the book detail API route handler now lives at
 * `@/features/review/api/books/[id]/route`. Importing the handler
 * from here keeps the App Router route mounted at `/api/books/[id]`
 * while all real logic lives in the feature module.
 */
export { GET } from "@/features/review/api/books/[id]/route";
