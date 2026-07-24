import { z } from "zod";

const EnvSchema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    ADMIN_PASSWORD: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    FIREBASE_PROJECT_ID: z.string().optional(),
    DATABASE_URL: z.string().optional(),
    // Feature flags env vars
    FEATURE_INGESTION: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_STORAGE: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_SEARCH: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_REVIEW: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_QA: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_QUESTION_BANK: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_CURRICULUM: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_SETTINGS: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
    FEATURE_AUTH: z.enum(["enabled", "disabled", "maintenance"]).default("enabled"),
});

export type Env = z.infer<typeof EnvSchema>;

export const env: Env = EnvSchema.parse(process.env);