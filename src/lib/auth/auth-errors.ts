// src/lib/auth/auth-errors.ts
// Maps raw Supabase Auth / OAuth / network errors into safe, actionable user-facing messages.

export type AuthErrorFlow = "login" | "signup" | "oauth";

export interface AuthErrorShape {
  readonly code?: string | undefined;
  readonly message?: string | undefined;
  readonly status?: number | undefined;
  readonly reasons?: readonly string[] | undefined;
}

/** Extracts normalized lowercase `code`, `message`, `reasons`, and HTTP `status` from an unknown error. */
export function readAuthErrorShape(error: unknown): AuthErrorShape {
  if (typeof error !== "object" || error === null) {
    return typeof error === "string" ? { message: error } : {};
  }
  const code =
    "code" in error && typeof error.code === "string" ? error.code.toLowerCase() : undefined;
  const message =
    "message" in error && typeof error.message === "string" ? error.message : undefined;
  const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
  const reasons =
    "reasons" in error && Array.isArray(error.reasons)
      ? error.reasons.filter((item): item is string => typeof item === "string")
      : undefined;
  return { code, message, status, reasons };
}

function isOfflineOrNetworkError(message: string): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  return /failed to fetch|networkerror|network request failed|load failed|timed? ?out|econnrefused/i.test(
    message
  );
}

/** Returns `true` when the raw Supabase Auth error represents a rate limit or cooldown throttle. */
export function isAuthRateLimitError(shape: AuthErrorShape): boolean {
  const message = shape.message ?? "";
  return (
    shape.status === 429 ||
    shape.code === "over_request_rate_limit" ||
    shape.code === "over_email_send_rate_limit" ||
    /rate limit|too many requests|for security purposes, you can only request this after|only request this after/i.test(
      message
    )
  );
}

/** Extracts wait seconds from Supabase cooldown messages like `"only request this after 42 seconds."` */
export function extractAuthCooldownSeconds(message: string | undefined): number | null {
  if (!message) return null;
  const match = /only request this after\s+(\d+)\s+seconds?/i.exec(message);
  const rawSeconds = match?.[1];
  if (!rawSeconds) return null;
  const parsed = Number.parseInt(rawSeconds, 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 3600 ? parsed : null;
}

/** Returns `true` when a login failure indicates the user has not confirmed their email yet. */
export function isEmailNotConfirmedError(error: unknown): boolean {
  const shape = readAuthErrorShape(error);
  return shape.code === "email_not_confirmed" || /email not confirmed/i.test(shape.message ?? "");
}

/** Returns `true` when the raw Supabase Auth error indicates a failed or expired CAPTCHA token. */
export function isAuthCaptchaError(shape: AuthErrorShape): boolean {
  const code = shape.code ?? "";
  const message = shape.message ?? "";
  return (
    code === "captcha_failed" ||
    /captcha.*(fail|invalid|verif|missing|required|timeout)|timeout-or-duplicate/i.test(message)
  );
}

/** Returns `true` when Supabase rejected a password due to breach/leaked-password checks. */
export function isLeakedPasswordError(shape: AuthErrorShape): boolean {
  const message = shape.message ?? "";
  return (
    Boolean(shape.reasons?.some((reason) => reason.toLowerCase() === "pwned")) ||
    /known to be weak|easy to guess|pwned|data breach|compromised/i.test(message)
  );
}

/**
 * Translates raw Supabase Auth, OAuth, or network errors into consistent, non-enumerating,
 * user-friendly copy without leaking internal provider strings.
 */
export function mapAuthErrorMessage(error: unknown, flow: AuthErrorFlow): string {
  const shape = readAuthErrorShape(error);
  const message = shape.message ?? "";
  const code = shape.code ?? "";

  if (isOfflineOrNetworkError(message)) {
    return "You appear to be offline or the connection timed out. Check your connection and try again.";
  }

  if (isAuthCaptchaError(shape)) {
    return "Security check expired or failed. Please try again.";
  }

  if (isAuthRateLimitError(shape)) {
    return flow === "signup"
      ? "Please wait a moment before requesting another verification email."
      : "Too many sign-in attempts. Please wait a minute and try again.";
  }

  if (flow === "login") {
    if (
      code === "invalid_credentials" ||
      /invalid login credentials|invalid email or password/i.test(message)
    ) {
      // Keep invalid email and wrong password identical to prevent account enumeration.
      return "Incorrect email or password. Check your details and try again.";
    }
    if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
      return "Verify your email before signing in. Check your inbox for the confirmation link.";
    }
    if (code === "user_banned" || /user.*banned|account.*disabled/i.test(message)) {
      return "This account is currently restricted. Contact support for help.";
    }
    return "Unable to sign in right now. Please try again.";
  }

  if (flow === "signup") {
    if (
      code === "user_already_exists" ||
      code === "email_exists" ||
      /already registered|already exists/i.test(message)
    ) {
      return "An account with this email already exists. Try signing in instead.";
    }
    if (isLeakedPasswordError(shape)) {
      return "This password has appeared in a known data breach or is too easy to guess. Choose a stronger, unique password.";
    }
    if (code === "weak_password" || /password.*at least|weak password/i.test(message)) {
      return "Password must be at least 8 characters. Choose a stronger, unique password and try again.";
    }
    if (
      code === "email_address_invalid" ||
      /invalid email|unable to validate email/i.test(message)
    ) {
      return "Enter a valid email address and try again.";
    }
    if (code === "signup_disabled" || /signups not allowed/i.test(message)) {
      return "New account registration is currently unavailable. Please try again later.";
    }
    return "Unable to create your account right now. Please try again.";
  }

  if (code === "provider_disabled" || /provider.*not enabled|unsupported provider/i.test(message)) {
    return "Google sign-in is temporarily unavailable. Continue with email instead.";
  }
  if (code === "access_denied" || /access_denied|cancell?ed/i.test(message)) {
    return "Google sign-in was cancelled. Try again or continue with email.";
  }
  return "Unable to connect with Google right now. Continue with email instead.";
}

/**
 * Translates `/auth/callback` error query keys into an actionable sign-in alert message.
 */
export function mapAuthCallbackErrorMessage(errorParam: string | undefined): string | null {
  if (!errorParam) {
    return null;
  }
  if (errorParam === "auth_callback_failed") {
    return "Sign-in could not be completed. The link may have expired or been cancelled — please try again.";
  }
  return "Your sign-in link expired or failed. Please try again.";
}
