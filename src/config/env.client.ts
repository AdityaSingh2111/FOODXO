// src/config/env.client.ts
// Zod-validated public environment variables (`NEXT_PUBLIC_*`) with a safe lazy accessor.
// Safe to import in Client Components; throws only when a provided public variable is malformed.
import { z } from "zod";

const optionalHttpUrlSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .url()
    .refine(
      (value) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      },
      { message: "URL must use http:// or https:// protocol." }
    )
    .optional()
);

const optionalNonEmptyStringSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional()
);

const optionalPhoneSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() || undefined : value),
  z
    .string()
    .regex(/^\+?[\d\s()-]{7,20}$/, "Support phone/WhatsApp must contain 7–15 digits.")
    .refine(
      (val) => {
        const digitCount = val.replace(/\D/g, "").length;
        return digitCount >= 7 && digitCount <= 15;
      },
      { message: "Support phone/WhatsApp must contain 7–15 digits." }
    )
    .optional()
);

export const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalHttpUrlSchema,
  NEXT_PUBLIC_SITE_URL: optionalHttpUrlSchema,
  NEXT_PUBLIC_SUPPORT_EMAIL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.email().optional()
  ),
  NEXT_PUBLIC_SUPPORT_PHONE: optionalPhoneSchema,
  NEXT_PUBLIC_SUPPORT_WHATSAPP: optionalPhoneSchema,
  NEXT_PUBLIC_LEGAL_ENTITY_NAME: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_REGISTERED_ADDRESS: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_SUPABASE_URL: optionalHttpUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_R2_PUBLIC_URL: optionalHttpUrlSchema,
  NEXT_PUBLIC_SENTRY_DSN: optionalHttpUrlSchema,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: optionalNonEmptyStringSchema,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: optionalNonEmptyStringSchema,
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
    NEXT_PUBLIC_SUPPORT_PHONE: process.env.NEXT_PUBLIC_SUPPORT_PHONE,
    NEXT_PUBLIC_SUPPORT_WHATSAPP: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP,
    NEXT_PUBLIC_LEGAL_ENTITY_NAME: process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME,
    NEXT_PUBLIC_REGISTERED_ADDRESS: process.env.NEXT_PUBLIC_REGISTERED_ADDRESS,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_R2_PUBLIC_URL: process.env.NEXT_PUBLIC_R2_PUBLIC_URL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  });
}
