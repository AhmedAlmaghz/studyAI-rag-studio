export type Brand<T, B> = T & { __brand: B };

export type BookId = Brand<string, "BookId">;
export type NodeId = Brand<string, "NodeId">;
export type ChunkId = Brand<string, "ChunkId">;
export type JobId = Brand<string, "JobId">;
export type UserId = Brand<string, "UserId">;

// helper functions
export const bookId = (s: string) => s as BookId;
export const nodeId = (s: string) => s as NodeId;
export const chunkId = (s: string) => s as ChunkId;
export const jobId = (s: string) => s as JobId;
export const userId = (s: string) => s as UserId;