/**
 * Re-export shim — the upload route handler now lives at
 * `@/features/ingestion/api/upload.route`. Importing the handler from
 * here keeps the App Router route mounted at `/api/upload` while all
 * real logic lives in the feature module.
 */
export { POST } from "@/features/ingestion/api/upload.route";
