// src/server/actions/auth.actions.ts
// Server Actions for atomic password sign-in, email signup, password reset, verification resend, and sign-out.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { routes } from "@/config/routes";
import { newPasswordSchema, signupFormSchema } from "@/features/auth/auth-schemas";
import {
  isAuthCaptchaError,
  isAuthRateLimitError,
  isEmailNotConfirmedError,
  isLeakedPasswordError,
  mapAuthErrorMessage,
  readAuthErrorShape,
} from "@/lib/auth/auth-errors";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { AppError } from "@/lib/errors/app-error";
import { runServerAction } from "@/server/actions/action-result";
import {
  enforceAuthRateLimits,
  handleAuthEmailProviderError,
  logAuthEmailFailure,
  recordPasswordUpdatedSideEffects,
  resolveSafeCallbackOrigin,
} from "@/server/auth/auth-action-helpers";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { assertPasswordNotBreached } from "@/server/security/pwned-password";
import {
  extractClientIpFromHeaders,
  hashRateLimitIdentifier,
  readRequestHeadersSafe,
} from "@/server/security/request-meta";
import { resolveAuthCaptchaToken, verifyTurnstileToken } from "@/server/security/turnstile";

import type { AppResult } from "@/lib/errors/app-error";

const authGuardInputSchema = z.object({
  flow: z.enum(["login", "signup", "password_reset"]),
  email: z.string().trim().email("Enter a valid email address."),
  turnstileToken: z.string().optional(),
});

const signInInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(1, "Password is required.")
    .max(128, "Password cannot exceed 128 characters."),
  turnstileToken: z.string().optional(),
});

const signUpInputSchema = signupFormSchema.extend({
  nextPath: z.string().optional(),
  turnstileToken: z.string().optional(),
});

const resetRequestInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  turnstileToken: z.string().optional(),
});

const resendVerificationInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  nextPath: z.string().optional(),
  turnstileToken: z.string().optional(),
});

const updatePasswordInputSchema = z.object({
  password: newPasswordSchema,
});

const AUTH_LIMIT = 10;

/**
 * Enforces sliding-window Upstash IP/account rate limiting and server-side Cloudflare Turnstile
 * `siteverify` validation before auth mutations proceed.
 */
export async function verifyAuthAttemptAction(
  input: unknown
): Promise<AppResult<{ readonly allowed: true }>> {
  return runServerAction(async () => {
    const parsed = authGuardInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceAuthRateLimits({
      ipKeyPrefix: "auth:ip",
      emailKeyPrefix: `auth:${parsed.flow}`,
      clientIp,
      emailHash,
      ipLimit: AUTH_LIMIT,
      emailLimit: AUTH_LIMIT,
      ipMessage:
        "Too many sign-in or signup attempts from this network. Please wait 15 minutes and try again.",
      emailMessage: "Too many attempts for this account. Please wait 15 minutes and try again.",
    });

    await verifyTurnstileToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: parsed.flow,
    });

    return { allowed: true } as const;
  });
}

/**
 * Authenticates email/password credentials server-side with atomic rate limits, Turnstile check,
 * live `profiles.is_active` enforcement, and AAL2 MFA step-up detection.
 */
export async function signInWithPasswordAction(
  input: unknown
): Promise<AppResult<{ readonly requiresMfa: boolean }>> {
  return runServerAction(async () => {
    const parsed = signInInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceAuthRateLimits({
      ipKeyPrefix: "auth:ip",
      emailKeyPrefix: "auth:login",
      clientIp,
      emailHash,
      ipLimit: AUTH_LIMIT,
      emailLimit: AUTH_LIMIT,
      ipMessage:
        "Too many sign-in attempts from this network. Please wait 15 minutes and try again.",
      emailMessage: "Too many attempts for this account. Please wait 15 minutes and try again.",
    });

    const captchaToken = await resolveAuthCaptchaToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: "login",
    });

    const supabase = await createServerSupabaseClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });

    if (signInError) {
      const shape = readAuthErrorShape(signInError);
      const friendlyMessage = mapAuthErrorMessage(signInError, "login");
      if (isAuthCaptchaError(shape)) {
        throw new AppError("VALIDATION_ERROR", friendlyMessage);
      }
      if (isEmailNotConfirmedError(signInError)) {
        throw new AppError("FORBIDDEN", friendlyMessage, { reason: "email_not_confirmed" });
      }
      if (isAuthRateLimitError(shape)) {
        throw new AppError("RATE_LIMITED", friendlyMessage);
      }
      throw new AppError("UNAUTHORIZED", friendlyMessage);
    }

    if (data.user && typeof supabase.from === "function") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_active")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profile && profile.is_active === false) {
        await supabase.auth.signOut().catch(() => undefined);
        throw new AppError(
          "FORBIDDEN",
          "This account is currently restricted. Contact support for help."
        );
      }
    }

    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const requiresMfa = aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2";

    return { requiresMfa };
  });
}

/**
 * Registers a new email/password account server-side with atomic Turnstile & rate limits,
 * sanitized PKCE callback URL, and structured provider error diagnostics.
 */
export async function signUpWithEmailAction(
  input: unknown
): Promise<AppResult<{ readonly status: "signed_in" | "confirmation_required" }>> {
  return runServerAction(async () => {
    const parsed = signUpInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceAuthRateLimits({
      ipKeyPrefix: "auth:ip",
      emailKeyPrefix: "auth:signup",
      clientIp,
      emailHash,
      ipLimit: AUTH_LIMIT,
      emailLimit: AUTH_LIMIT,
      ipMessage:
        "Too many signup attempts from this network. Please wait 15 minutes and try again.",
      emailMessage: "Too many attempts for this account. Please wait 15 minutes and try again.",
    });

    const captchaToken = await resolveAuthCaptchaToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: "signup",
    });

    await assertPasswordNotBreached(parsed.password);

    const origin = resolveSafeCallbackOrigin(reqHeaders);
    const safeNext = sanitizeRedirectPath(parsed.nextPath, routes.public.home);
    const emailRedirectTo = `${origin}${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`;
    const supabase = await createServerSupabaseClient();

    let signUpResult: Awaited<ReturnType<typeof supabase.auth.signUp>>;
    try {
      signUpResult = await supabase.auth.signUp({
        email: parsed.email,
        password: parsed.password,
        options: {
          data: { full_name: parsed.fullName },
          emailRedirectTo,
          ...(captchaToken ? { captchaToken } : {}),
        },
      });
    } catch (caught: unknown) {
      logAuthEmailFailure({
        action: "signup",
        emailHash,
        message: caught instanceof Error ? caught.message : "Unknown signup transport failure",
      });
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to create your account right now. Please try again."
      );
    }

    const { data, error: signUpError } = signUpResult;
    if (signUpError) {
      const shape = readAuthErrorShape(signUpError);
      if (
        (shape.status !== undefined && shape.status >= 500) ||
        shape.code === "unexpected_failure"
      ) {
        logAuthEmailFailure({
          action: "signup",
          emailHash,
          status: shape.status,
          code: shape.code,
          message: shape.message ?? "Signup email delivery failure",
        });
      }

      const friendlyMessage = mapAuthErrorMessage(signUpError, "signup");
      if (isAuthCaptchaError(shape)) {
        throw new AppError("VALIDATION_ERROR", friendlyMessage);
      }
      if (isAuthRateLimitError(shape)) {
        throw new AppError("RATE_LIMITED", friendlyMessage);
      }
      if (shape.code === "user_already_exists" || shape.code === "email_exists") {
        throw new AppError("CONFLICT", friendlyMessage);
      }
      if (shape.code === "weak_password" || shape.code === "email_address_invalid") {
        throw new AppError("VALIDATION_ERROR", friendlyMessage);
      }
      throw new AppError("INTERNAL_ERROR", friendlyMessage);
    }

    return {
      status: data.session ? "signed_in" : "confirmation_required",
    } as const;
  });
}

/**
 * Sends a password recovery email via Supabase Auth with Turnstile verification, Upstash rate
 * limiting, structured delivery diagnostics, and non-enumerating unknown-account semantics.
 */
export async function requestPasswordResetAction(
  input: unknown
): Promise<AppResult<{ readonly sent: true }>> {
  return runServerAction(async () => {
    const parsed = resetRequestInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceAuthRateLimits({
      ipKeyPrefix: "auth:ip",
      emailKeyPrefix: "auth:password_reset",
      clientIp,
      emailHash,
      ipLimit: AUTH_LIMIT,
      emailLimit: 5,
      ipMessage: "Too many password reset attempts from this network. Please wait 15 minutes.",
      emailMessage:
        "Too many reset requests for this email. Please wait 15 minutes and check your inbox.",
    });

    const captchaToken = await resolveAuthCaptchaToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: "password_reset",
    });

    const origin = resolveSafeCallbackOrigin(reqHeaders);
    const redirectTo = `${origin}${routes.auth.callback}?next=${encodeURIComponent(routes.auth.resetPassword)}`;
    const supabase = await createServerSupabaseClient();

    let resetError: unknown = null;
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
        redirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      });
      resetError = error;
    } catch (caught: unknown) {
      logAuthEmailFailure({
        action: "password_reset",
        emailHash,
        message: caught instanceof Error ? caught.message : "Unknown reset transport failure",
      });
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to reach the password reset email service right now. Please try again shortly."
      );
    }

    if (resetError) {
      handleAuthEmailProviderError({
        action: "password_reset",
        emailHash,
        error: resetError,
        rateLimitMessage: "Please wait a moment before requesting another password reset email.",
        unavailableMessage:
          "Password reset via email is currently unavailable. Please contact support or try again later.",
        deliveryErrorMessage:
          "Unable to send password reset email right now due to a delivery error. Please try again shortly.",
      });
    }

    return { sent: true } as const;
  });
}

/**
 * Re-sends a signup confirmation email with Upstash rate limiting, preserving safe `nextPath`
 * redirects and surfacing real Supabase SMTP/provider delivery failures.
 */
export async function resendVerificationEmailAction(
  input: unknown
): Promise<AppResult<{ readonly sent: true }>> {
  return runServerAction(async () => {
    const parsed = resendVerificationInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
    const emailHash = hashRateLimitIdentifier(parsed.email);

    await enforceAuthRateLimits({
      ipKeyPrefix: "auth:resend_verify:ip",
      emailKeyPrefix: "auth:resend_verify:email",
      clientIp,
      emailHash,
      ipLimit: 5,
      emailLimit: 3,
      ipMessage: "Too many verification requests from this network. Please wait 15 minutes.",
      emailMessage:
        "Verification email was recently sent. Please check your inbox or wait 15 minutes.",
    });

    const captchaToken = await resolveAuthCaptchaToken({
      token: parsed.turnstileToken,
      remoteIp: clientIp,
      expectedAction: "resend",
    });

    const origin = resolveSafeCallbackOrigin(reqHeaders);
    const safeNext = sanitizeRedirectPath(parsed.nextPath, routes.public.home);
    const emailRedirectTo =
      safeNext !== routes.public.home
        ? `${origin}${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`
        : `${origin}${routes.auth.callback}`;

    const supabase = await createServerSupabaseClient();

    let resendError: unknown = null;
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: parsed.email,
        options: {
          emailRedirectTo,
          ...(captchaToken ? { captchaToken } : {}),
        },
      });
      resendError = error;
    } catch (caught: unknown) {
      logAuthEmailFailure({
        action: "resend_verification",
        emailHash,
        message: caught instanceof Error ? caught.message : "Unknown transport failure",
      });
      throw new AppError(
        "INTERNAL_ERROR",
        "Unable to reach the email verification service right now. Please try again shortly."
      );
    }

    if (resendError) {
      handleAuthEmailProviderError({
        action: "resend_verification",
        emailHash,
        error: resendError,
        rateLimitMessage: "Please wait a moment before requesting another verification email.",
        unavailableMessage:
          "Email verification is currently unavailable. Please contact support or try again later.",
        deliveryErrorMessage:
          "Unable to send verification email right now due to a delivery error. Please try again shortly.",
      });
    }

    return { sent: true } as const;
  });
}

/**
 * Updates the password for an authenticated recovery session (`/auth/reset-password`), enforcing
 * AAL2 when a verified TOTP factor exists, revoking other sessions, and sending a security alert.
 */
export async function updatePasswordAction(
  input: unknown
): Promise<AppResult<{ readonly updated: true }>> {
  return runServerAction(async () => {
    const parsed = updatePasswordInputSchema.parse(input);
    const reqHeaders = await readRequestHeadersSafe();
    const clientIp = extractClientIpFromHeaders(reqHeaders);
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

    if (typeof supabase.auth.mfa?.listFactors === "function") {
      const [{ data: factorsData }, { data: aalData }] = await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
      const hasVerifiedTotp = Boolean(
        factorsData?.totp?.some((f) => f.status === "verified") ||
        factorsData?.all?.some((f) => f.factor_type === "totp" && f.status === "verified")
      );
      if (hasVerifiedTotp && aalData?.currentLevel !== "aal2") {
        throw new AppError(
          "MFA_REQUIRED",
          "Complete two-factor verification before updating your password."
        );
      }
    }

    await assertPasswordNotBreached(parsed.password);

    const { error } = await supabase.auth.updateUser({ password: parsed.password });
    if (error) {
      const shape = readAuthErrorShape(error);
      if (isLeakedPasswordError(shape)) {
        throw new AppError(
          "VALIDATION_ERROR",
          "This password has appeared in a known data breach or is too easy to guess. Choose a stronger, unique password."
        );
      }
      throw new AppError(
        "VALIDATION_ERROR",
        error.message || "Unable to update password. Choose a stronger password."
      );
    }

    await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
    await recordPasswordUpdatedSideEffects({
      userId: user.id,
      email: user.email,
      clientIp,
    });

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
