// src/server/auth/auth-action-helpers.ts
// Server-only helpers for auth rate-limit buckets, non-PII delivery logging, audit logs, and security alerts.
import "server-only";

import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import {
  extractAuthCooldownSeconds,
  isAuthCaptchaError,
  isAuthRateLimitError,
  readAuthErrorShape,
} from "@/lib/auth/auth-errors";
import { AppError } from "@/lib/errors/app-error";
import { renderBrandedEmailHtml } from "@/server/adapters/notifications/email-layout";
import { sendTransactionalEmail } from "@/server/adapters/notifications/email-provider";
import { insertAuditLog } from "@/server/data/repositories/operations.repo";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { HeaderLookup } from "@/server/security/request-meta";

const AUTH_WINDOW_SECONDS = 900;

/** Resolves a trusted callback origin from request headers or canonical site configuration. */
export function resolveSafeCallbackOrigin(reqHeaders: HeaderLookup | null): string {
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

/** Emits structured non-PII (`emailHash` only) diagnostics when auth email dispatch fails. */
export function logAuthEmailFailure(params: {
  readonly action: "resend_verification" | "password_reset" | "signup";
  readonly emailHash: string;
  readonly status?: number | undefined;
  readonly code?: string | undefined;
  readonly message: string;
}): void {
  if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
    process.stderr.write(
      `${JSON.stringify({
        level: "error",
        event: "auth_email_delivery_failed",
        action: params.action,
        emailHash: params.emailHash,
        ...(params.status !== undefined ? { status: params.status } : {}),
        ...(params.code ? { code: params.code } : {}),
        reason: params.message.replace(/[\r\n]+/g, " ").slice(0, 200),
      })}\n`
    );
  }
}

/** Enforces per-IP (when client IP is known) and per-hashed-email sliding-window auth rate limits. */
export async function enforceAuthRateLimits(params: {
  readonly ipKeyPrefix: string;
  readonly emailKeyPrefix: string;
  readonly clientIp: string;
  readonly emailHash: string;
  readonly ipLimit: number;
  readonly emailLimit: number;
  readonly ipMessage: string;
  readonly emailMessage: string;
}): Promise<void> {
  // Skip shared IP bucket when proxy headers are absent so unrelated callers do not lock each other out.
  if (params.clientIp !== "unknown") {
    await enforceActionRateLimit(
      {
        key: `${params.ipKeyPrefix}:${params.clientIp}`,
        limit: params.ipLimit,
        windowSeconds: AUTH_WINDOW_SECONDS,
      },
      params.ipMessage
    );
  }

  await enforceActionRateLimit(
    {
      key: `${params.emailKeyPrefix}:${params.emailHash}`,
      limit: params.emailLimit,
      windowSeconds: AUTH_WINDOW_SECONDS,
    },
    params.emailMessage
  );
}

/** Evaluates a Supabase Auth email error, logging diagnostics and throwing safe AppErrors for delivery/rate issues. */
export function handleAuthEmailProviderError(params: {
  readonly action: "resend_verification" | "password_reset";
  readonly emailHash: string;
  readonly error: unknown;
  readonly rateLimitMessage: string;
  readonly unavailableMessage: string;
  readonly deliveryErrorMessage: string;
}): "suppressed_non_enumerating" {
  const shape = readAuthErrorShape(params.error);
  const code = shape.code;
  const message = shape.message ?? "Supabase Auth email dispatch failed";

  logAuthEmailFailure({
    action: params.action,
    emailHash: params.emailHash,
    status: shape.status,
    code,
    message,
  });

  if (isAuthCaptchaError(shape)) {
    throw new AppError("VALIDATION_ERROR", "Security check expired or failed. Please try again.");
  }

  if (isAuthRateLimitError(shape)) {
    const retryAfterSeconds = extractAuthCooldownSeconds(shape.message);
    if (retryAfterSeconds !== null) {
      throw new AppError(
        "RATE_LIMITED",
        `Please wait ${String(retryAfterSeconds)} seconds before requesting another email.`,
        { retryAfterSeconds }
      );
    }
    throw new AppError("RATE_LIMITED", params.rateLimitMessage);
  }

  if (code === "user_not_found") {
    return "suppressed_non_enumerating";
  }

  if (code === "email_address_invalid" || /invalid email/i.test(message)) {
    throw new AppError("VALIDATION_ERROR", "Enter a valid email address and try again.");
  }

  if (code === "email_provider_disabled" || code === "signup_disabled") {
    throw new AppError("INTERNAL_ERROR", params.unavailableMessage);
  }

  throw new AppError("INTERNAL_ERROR", params.deliveryErrorMessage);
}

/** Best-effort records an immutable audit trail entry and sends a security email after password update. */
export async function recordPasswordUpdatedSideEffects(params: {
  readonly userId: string;
  readonly email: string | undefined;
  readonly clientIp: string;
}): Promise<void> {
  try {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
      const svc = createServiceRoleClient();
      await insertAuditLog(svc, {
        actorId: params.userId,
        actorRole: "authenticated",
        action: "auth.password_updated",
        entityType: "auth.users",
        entityId: params.userId,
        metadata: {
          ipAddress: params.clientIp !== "unknown" ? params.clientIp : null,
        },
      });
    }
  } catch {
    // Non-blocking in unit tests or when service-role credentials are unavailable.
  }

  if (!params.email) {
    return;
  }

  try {
    const headline = "Your password was updated";
    const detail = `Your ${brandConfig.name} account password was just changed. If you did not make this change, reset your password immediately and contact support.`;
    const loginHref = `${getCanonicalSiteUrl()}${routes.auth.login}`;

    await sendTransactionalEmail({
      to: params.email,
      subject: `[${brandConfig.name}] ${headline}`,
      html: renderBrandedEmailHtml({
        headline,
        detail,
        ctaLabel: "Review account sign-in",
        ctaHref: loginHref,
      }),
      text: `${headline}\n\n${detail}\n\nSign in: ${loginHref}`,
    });
  } catch {
    // Best-effort security alert; never fail password update if transactional email is unconfigured.
  }
}
