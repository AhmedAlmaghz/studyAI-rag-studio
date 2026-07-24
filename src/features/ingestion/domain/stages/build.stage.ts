/**
 * Stage C — build.
 *
 * Section → node graph conversion. Walks the flat `LogicalSection[]`
 * produced by parse, attaches ancestor titles, generates path tokens
 * (u1/l2/s3/...), and slices oversized nodes so downstream chunking
 * never sees a single node >SPLIT_BYTES.
 */
export { chunkNodeText } from "@/shared/util/chunking";
export { SPLIT_BYTES } from "@/lib/pipeline";
