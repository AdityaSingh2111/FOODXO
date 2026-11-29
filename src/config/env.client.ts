// src/config/env.client.ts
// Zod-validated public environment variables (`NEXT_PUBLIC_*`) with a safe lazy accessor.
// Safe to import in Client Components; throws only when a provided public variable is malformed.
import { z } from "zod";

const optionalUrlSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.url().optional()
);

const optionalNonEmptyStringSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional()
);

export const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? "http://localhost:3000" : value),
    z.url().default("http://localhost:3000")
  ),
  NEXT_PUBLIC_SITE_URL: optionalUrlSchema,
  NEXT_PUBLIC_SUPPORT_EMAIL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.email().optional()
  ),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_R2_PUBLIC_URL: optionalUrlSchema,
  NEXT_PUBLIC_SENTRY_DSN: optionalUrlSchema,
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

/**
 * Parses and validates public environment variables from an explicit record (useful for tests).
 */
export function parseClientEnv(raw: Record<string, string | undefined>): ClientEnv {
  return clientEnvSchema.parse(raw);
}

/**
 * Lazily reads and validates `NEXT_PUBLIC_*` variables from `process.env`.
 * Static property accesses preserve Next.js client bundle inlining.
 */
export function getClientEnv(): ClientEnv {
  return parseClientEnv({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPPORT_EMAIL: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_R2_PUBLIC_URL: process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });
}
