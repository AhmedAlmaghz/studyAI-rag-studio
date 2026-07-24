/**
 * Re-export shim — the existing-book check route handler now lives at
 * `@/features/ingestion/api/books/exists.route`. Importing the handler
 * from here keeps the App Router route mounted at `/api/books/exists`
 * while all real logic lives in the feature module.
 */
export { POST } from "@/features/ingestion/api/books/exists.route";
