// src/server/actions/auth.actions.ts
// Server Actions for auth rate/Turnstile pre-flight, password reset, verification resend, and sign-out.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { runServerAction } from "@/server/actions/action-result";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { enforceActionRateLimit } from "@/server/security/rate-limit";
import {
  extractClientIpFromHeaders,
  hashRateLimitIdentifier,
  readRequestHeadersSafe,
} from "@/server/security/request-meta";
import { verifyTurnstileToken } from "@/server/security/turnstile";

import type { AppResult } from "@/lib/errors/app-error";

const authGuardInputSchema = z.object({
  flow: z.enum(["login", "signup", "password_reset"]),
  email: z.string().trim().email("Enter a valid email address."),
  turnstileToken: z.string().optional(),
});

const resetRequestInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  turnstileToken: z.string().optional(),
});

const resendVerificationInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

const updatePasswordInputSchema = z.object({
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password cannot exceed 128 characters."),
});

const AUTH_LIMIT = 10;
const AUTH_WINDOW_SECONDS = 900;

function resolveSafeCallbackOrigin(
  reqHeaders: { readonly get: (name: string) => string | null } | null
): string {
  const canonical = getCanonicalSiteUrl();
  const hostHeader = (reqHeaders?.get("x-forwarded-host") ?? reqHeaders?.get("host") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  if (hostHeader) {
    const isLocal =
      hostHeader.startsWith("localhost:") ||
      hostHeader === "localhost" ||
      hostHeader.startsWith("127.0.0.1:") ||
      hostHeader === "127.0.0.1";
    const canonicalHost = new URL(canonical).host.toLowerCase();
    if (isLocal || hostHeader === canonicalHost) {
      const proto = isLocal ? "http" : "https";
      return `${proto}://${hostHeader}`;
    }
  }
  return canonical;
}

/**
 * Enforces sliding-window Upstash IP/account rate limiting (10 req / 15 min) and server-side
 * Cloudflare Turnstile `siteverify` validation before auth mutations proceed.
 */
export async function verifyAuthAttemptAction(
  input: unknown
): Promise<AppResult<{ readonly allowed: true }>> {
  return runServerAction(async () => {
    const parsed = authGuardInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceActionRateLimit(
      { key: `auth:ip:${clientIp}`, limit: AUTH_LIMIT, windowSeconds: AUTH_WINDOW_SECONDS },
      "Too many sign-in or signup attempts from this network. Please wait 15 minutes and try again."
    );
    await enforceActionRateLimit(
      {
        key: `auth:${parsed.flow}:${emailHash}`,
        limit: AUTH_LIMIT,
        windowSeconds: AUTH_WINDOW_SECONDS,
      },
      "Too many attempts for this account. Please wait 15 minutes and try again."
    );

    await verifyTurnstileToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: parsed.flow,
    });

    return { allowed: true } as const;
  });
}

/**
 * Sends a password recovery email via Supabase Auth with Turnstile verification,
 * Upstash rate limiting, and non-enumerating success semantics.
 */
export async function requestPasswordResetAction(
  input: unknown
): Promise<AppResult<{ readonly sent: true }>> {
  return runServerAction(async () => {
    const parsed = resetRequestInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceActionRateLimit(
      { key: `auth:ip:${clientIp}`, limit: AUTH_LIMIT, windowSeconds: AUTH_WINDOW_SECONDS },
      "Too many password reset attempts from this network. Please wait 15 minutes."
    );
    await enforceActionRateLimit(
      { key: `auth:password_reset:${emailHash}`, limit: 5, windowSeconds: AUTH_WINDOW_SECONDS },
      "Too many reset requests for this email. Please wait 15 minutes and check your inbox."
    );

    await verifyTurnstileToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: "password_reset",
    });

    const origin = resolveSafeCallbackOrigin(reqHeaders);
    const redirectTo = `${origin}${routes.auth.callback}?next=${encodeURIComponent(routes.auth.resetPassword)}`;
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, { redirectTo });

    if (error && (error.status === 429 || error.code === "over_email_send_rate_limit")) {
      throw new AppError(
        "RATE_LIMITED",
        "Please wait a moment before requesting another password reset email."
      );
    }

    return { sent: true } as const;
  });
}

/**
 * Re-sends a signup confirmation email with Upstash rate limiting.
 */
export async function resendVerificationEmailAction(
  input: unknown
): Promise<AppResult<{ readonly sent: true }>> {
  return runServerAction(async () => {
    const parsed = resendVerificationInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceActionRateLimit(
      { key: `auth:resend_verify:ip:${clientIp}`, limit: 5, windowSeconds: AUTH_WINDOW_SECONDS },
      "Too many verification requests from this network. Please wait 15 minutes."
    );
    await enforceActionRateLimit(
      {
        key: `auth:resend_verify:email:${emailHash}`,
        limit: 3,
        windowSeconds: AUTH_WINDOW_SECONDS,
      },
      "Verification email was recently sent. Please check your inbox or wait 15 minutes."
    );

    const origin = resolveSafeCallbackOrigin(reqHeaders);
    const emailRedirectTo = `${origin}${routes.auth.callback}`;
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: parsed.email,
      options: { emailRedirectTo },
    });

    if (error && (error.status === 429 || error.code === "over_email_send_rate_limit")) {
      throw new AppError(
        "RATE_LIMITED",
        "Please wait a moment before requesting another verification email."
      );
    }

    return { sent: true } as const;
  });
}

/**
 * Updates the password for an authenticated recovery session (`/auth/reset-password`).
 */
export async function updatePasswordAction(
  input: unknown
): Promise<AppResult<{ readonly updated: true }>> {
  return runServerAction(async () => {
    const parsed = updatePasswordInputSchema.parse(input);
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      throw new AppError(
        "UNAUTHORIZED",
        "Your password reset link has expired. Request a new reset link."
      );
    }

    const { error } = await supabase.auth.updateUser({ password: parsed.password });
    if (error) {
      throw new AppError(
        "VALIDATION_ERROR",
        error.message || "Unable to update password. Choose a stronger password."
      );
    }

    return { updated: true } as const;
  });
}

/**
 * Signs out the active user session cookie scope and redirects cleanly to `routes.auth.login`.
 */
export async function signOutAction(): Promise<never> {
  try {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  } catch {
    // Always complete local redirect cleanup even if upstream token revocation fails.
  }

  // Signal post-logout context so /auth/login Back navigation exits to "/" instead of bouncing into a protected route.
  redirect(`${routes.auth.login}?reason=signed_out`);
}
