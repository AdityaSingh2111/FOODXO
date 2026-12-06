// src/server/security/turnstile.ts
// Server-side Cloudflare Turnstile siteverify verification with host validation and test bypass.
import "server-only";

import { getCanonicalSiteUrl } from "@/config/brand";
import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";

export interface VerifyTurnstileInput {
  readonly token: string | null | undefined;
  readonly remoteIp?: string | null | undefined;
  readonly expectedAction?: string | undefined;
}

interface TurnstileVerifyPayload {
  readonly success?: boolean;
  readonly hostname?: string;
  readonly action?: string;
  readonly "error-codes"?: readonly string[];
}

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5000;

function isAllowedTurnstileHostname(returnedHost: string): boolean {
  const normalized = returnedHost.trim().toLowerCase();
  if (!normalized) return false;

  try {
    const canonicalHost = new URL(getCanonicalSiteUrl()).hostname.toLowerCase();
    if (normalized === canonicalHost) return true;
  } catch {
    // Fallback below if canonical URL cannot be parsed.
  }

  if (process.env.VERCEL_ENV === "preview" && normalized.endsWith(".vercel.app")) {
    return true;
  }

  return (
    process.env.NODE_ENV !== "production" &&
    (normalized === "localhost" || normalized === "127.0.0.1")
  );
}

/**
 * Validates a Cloudflare Turnstile challenge response server-side against Cloudflare `siteverify`.
 * Bypasses cleanly in local dev/test when `TURNSTILE_SECRET_KEY` is unconfigured; fails closed
 * whenever configured or in Vercel production deployments without secret configuration.
 */
export async function verifyTurnstileToken(input: VerifyTurnstileInput): Promise<void> {
  const secret = getServerEnv().TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    const siteKeyConfigured = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
    if (siteKeyConfigured || process.env.VERCEL_ENV === "production") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Human verification is temporarily unavailable. Please try again."
      );
    }
    return;
  }

  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token) {
    throw new AppError("VALIDATION_ERROR", "Complete the security verification challenge first.");
  }

  const formBody = new URLSearchParams({
    secret,
    response: token,
  });
  if (input.remoteIp && input.remoteIp !== "unknown") {
    formBody.set("remoteip", input.remoteIp);
  }

  let response: Response;
  try {
    response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Security verification could not be completed. Please retry."
    );
  }

  if (!response.ok) {
    throw new AppError("VALIDATION_ERROR", "Security verification failed. Please retry.");
  }

  const data = (await response.json().catch(() => null)) as TurnstileVerifyPayload | null;
  if (!data?.success) {
    throw new AppError("VALIDATION_ERROR", "Security check expired or failed. Please try again.");
  }

  if (input.expectedAction && data.action && data.action !== input.expectedAction) {
    throw new AppError("VALIDATION_ERROR", "Security verification mismatch. Please retry.");
  }

  if (process.env.NODE_ENV === "production" && data.hostname) {
    if (!isAllowedTurnstileHostname(data.hostname)) {
      throw new AppError("VALIDATION_ERROR", "Security verification origin mismatch.");
    }
  }
}

/**
 * Coordinates Turnstile enforcement for Supabase Auth mutations:
 * - When `SUPABASE_AUTH_CAPTCHA_ENABLED=true`, avoids double-consuming the single-use token
 *   in Next.js, enforces presence when Turnstile is active, and returns `captchaToken` for GoTrue.
 * - Otherwise verifies the token via `verifyTurnstileToken` on the Next.js server directly.
 */
export async function resolveAuthCaptchaToken(
  input: VerifyTurnstileInput
): Promise<string | undefined> {
  const env = getServerEnv();
  const nativeCaptchaEnabled = env.SUPABASE_AUTH_CAPTCHA_ENABLED?.trim().toLowerCase() === "true";

  if (!nativeCaptchaEnabled) {
    await verifyTurnstileToken(input);
    return undefined;
  }

  const token = typeof input.token === "string" ? input.token.trim() : "";
  const captchaRequired =
    Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) ||
    Boolean(env.TURNSTILE_SECRET_KEY?.trim()) ||
    process.env.VERCEL_ENV === "production";

  if (captchaRequired && !token) {
    throw new AppError("VALIDATION_ERROR", "Complete the security verification challenge first.");
  }

  return token.length > 0 ? token : undefined;
}
