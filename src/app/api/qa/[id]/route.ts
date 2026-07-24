/**
 * Re-export shim — the QA API route handler now lives at
 * `@/features/qa/api/qa/[id]/route`. Importing the handler from here
 * keeps the App Router route mounted at `/api/qa/[id]` while all
 * real logic lives in the feature module.
 */
export { POST, GET } from "@/features/qa/api/qa/[id]/route";
