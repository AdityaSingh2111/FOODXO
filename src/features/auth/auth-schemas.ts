// src/features/auth/auth-schemas.ts
// Client-safe Zod validation schemas for email/password sign-in, signup, and 6-digit TOTP codes.
import { z } from "zod";

/**
 * Login form payload validation schema.
 */
export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

/** Shared new-password schema enforcing length bounds and rejecting whitespace-only strings. */
export const newPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password cannot exceed 128 characters.")
  .refine((val) => /\S/.test(val), "Password cannot be only spaces.");

/**
 * Registration form payload validation schema.
 */
export const signupFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name cannot exceed 100 characters."),
  email: z.string().trim().email("Enter a valid email address."),
  password: newPasswordSchema,
});

export type SignupFormValues = z.infer<typeof signupFormSchema>;

/**
 * Forgot-password email request schema.
 */
export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

/**
 * Password reset form validation schema with confirmation matching.
 */
export const resetPasswordSchema = z
  .object({
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

/**
 * Authenticator app 6-digit TOTP verification code schema.
 */
export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app.");

/**
 * Extracts first-seen inline error messages keyed strictly by known field names.
 */
export function extractAuthFieldErrors<K extends string>(
  error: z.ZodError,
  allowedFields: readonly K[]
): Partial<Record<K, string | undefined>> {
  const result: Partial<Record<K, string | undefined>> = {};
  for (const issue of error.issues) {
    const rawKey = issue.path[0];
    if (typeof rawKey !== "string") continue;
    const matched = allowedFields.find((field) => field === rawKey);
    if (matched && !result[matched]) {
      result[matched] = issue.message;
    }
  }
  return result;
}
