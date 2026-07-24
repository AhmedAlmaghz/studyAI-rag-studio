/**
 * Re-export shim — the page now lives at
 * `@/features/ingestion/ui/upload-page`. Importing the feature page from
 * here keeps the App Router route mounted at `/upload` while all real
 * logic lives in the feature module.
 */
export { default } from "@/features/ingestion/ui/upload-page";
export { default as UploadPage } from "@/features/ingestion/ui/upload-page";
