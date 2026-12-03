// src/server/actions/auth.actions.ts
// Server Actions for Upstash + Turnstile pre-flight auth protection and SSR sign-out cleanup.
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { routes } from "@/config/routes";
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

const AUTH_LIMIT = 10;
const AUTH_WINDOW_SECONDS = 900;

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
