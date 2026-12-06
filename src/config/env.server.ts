// src/config/env.server.ts
// Server-only Zod-validated secret environment variable accessor.
// Guarded by `import "server-only"` so accidental client bundling fails immediately.
import "server-only";

import { z } from "zod";

const optionalSecretSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional()
);

const optionalEmailSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.email().optional()
);

const optionalVapidSubjectSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .refine((v) => v.startsWith("mailto:") || v.startsWith("https://"), {
      message: "VAPID_SUBJECT must start with mailto: or https://.",
    })
    .optional()
);

const optionalUrlSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.url().optional()
);

export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optionalSecretSchema,
  SUPABASE_JWT_SECRET: optionalSecretSchema,
  CLOUDFLARE_R2_ACCOUNT_ID: optionalSecretSchema,
  CLOUDFLARE_R2_ACCESS_KEY_ID: optionalSecretSchema,
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: optionalSecretSchema,
  CLOUDFLARE_R2_BUCKET_NAME: optionalSecretSchema,
  R2_ACCOUNT_ID: optionalSecretSchema,
  R2_ACCESS_KEY_ID: optionalSecretSchema,
  R2_SECRET_ACCESS_KEY: optionalSecretSchema,
  R2_BUCKET_NAME: optionalSecretSchema,
  R2_PUBLIC_BASE_URL: optionalUrlSchema,
  BREVO_API_KEY: optionalSecretSchema,
  EMAIL_FROM_ADDRESS: optionalEmailSchema,
  EMAIL_REPLY_TO: optionalEmailSchema,
  RESEND_API_KEY: optionalSecretSchema,
  RESEND_FROM_EMAIL: optionalEmailSchema,
  TELEGRAM_BOT_TOKEN: optionalSecretSchema,
  TELEGRAM_ADMIN_CHAT_ID: optionalSecretSchema,
  TELEGRAM_CHEF_GROUP_CHAT_ID: optionalSecretSchema,
  UPSTASH_REDIS_REST_URL: optionalUrlSchema,
  UPSTASH_REDIS_REST_TOKEN: optionalSecretSchema,
  TURNSTILE_SECRET_KEY: optionalSecretSchema,
  SUPABASE_AUTH_CAPTCHA_ENABLED: optionalSecretSchema,
  CRON_SECRET: optionalSecretSchema,
  VAPID_PUBLIC_KEY: optionalSecretSchema,
  VAPID_PRIVATE_KEY: optionalSecretSchema,
  VAPID_SUBJECT: optionalVapidSubjectSchema,
  RAZORPAY_KEY_ID: optionalSecretSchema,
  RAZORPAY_KEY_SECRET: optionalSecretSchema,
  RAZORPAY_WEBHOOK_SECRET: optionalSecretSchema,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and validates server-only environment variables from an explicit record.
 */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  return serverEnvSchema.parse(raw);
}

/**
 * Lazily reads and validates server-only secrets from `process.env`.
 * Deferred execution prevents Next.js build failures when runtime secrets are injected at deploy time.
 */
export function getServerEnv(): ServerEnv {
  return parseServerEnv({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_JWT_SECRET: process.env.SUPABASE_JWT_SECRET,
    CLOUDFLARE_R2_ACCOUNT_ID: process.env.CLOUDFLARE_R2_ACCOUNT_ID,
    CLOUDFLARE_R2_ACCESS_KEY_ID: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID,
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
    CLOUDFLARE_R2_BUCKET_NAME: process.env.CLOUDFLARE_R2_BUCKET_NAME,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    EMAIL_FROM_ADDRESS: process.env.EMAIL_FROM_ADDRESS,
    EMAIL_REPLY_TO: process.env.EMAIL_REPLY_TO,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_ADMIN_CHAT_ID: process.env.TELEGRAM_ADMIN_CHAT_ID,
    TELEGRAM_CHEF_GROUP_CHAT_ID: process.env.TELEGRAM_CHEF_GROUP_CHAT_ID,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    SUPABASE_AUTH_CAPTCHA_ENABLED: process.env.SUPABASE_AUTH_CAPTCHA_ENABLED,
    CRON_SECRET: process.env.CRON_SECRET,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
  });
}

/**
 * Returns a required server secret or throws an explicit configuration error if missing.
 */
export function requireServerSecret<K extends keyof ServerEnv>(key: K): string {
  const env = getServerEnv();
  const value = env[key];
  if (!value) {
    throw new Error(`Missing required server environment variable: ${String(key)}`);
  }
  return value;
}
