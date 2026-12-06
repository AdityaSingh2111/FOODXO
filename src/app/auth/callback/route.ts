// src/app/auth/callback/route.ts
// Server PKCE OAuth and cross-device email token_hash verification callback with open-redirect sanitization.
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { exchangePkceCodeAndCheckAal, verifyEmailOtpAndCheckAal } from "@/server/auth/session";

import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";

const ALLOWED_EMAIL_OTP_TYPES = [
  "signup",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
  "email",
] as const satisfies readonly EmailOtpType[];

function parseAllowedEmailOtpType(rawType: string | null): EmailOtpType | null {
  if (!rawType) return null;
  return ALLOWED_EMAIL_OTP_TYPES.find((allowed) => allowed === rawType) ?? null;
}

/**
 * Exchanges a one-time PKCE / OAuth `code` or cross-device email `token_hash` + `type`
 * for a verified Supabase SSR session, ensures baseline profile & role exist, and redirects cleanly.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = parseAllowedEmailOtpType(searchParams.get("type"));
  const oauthError = searchParams.get("error");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), routes.public.home);

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`${routes.auth.login}?error=auth_callback_failed`, request.url)
    );
  }

  let outcome: Awaited<ReturnType<typeof exchangePkceCodeAndCheckAal>>;
  if (code) {
    outcome = await exchangePkceCodeAndCheckAal(code);
  } else if (tokenHash && otpType) {
    outcome = await verifyEmailOtpAndCheckAal(tokenHash, otpType);
  } else {
    return NextResponse.redirect(
      new URL(`${routes.auth.login}?error=auth_callback_failed`, request.url)
    );
  }

  if (!outcome.ok) {
    return NextResponse.redirect(
      new URL(`${routes.auth.login}?error=auth_callback_failed`, request.url)
    );
  }

  if (outcome.requiresMfa) {
    return NextResponse.redirect(
      new URL(`${routes.auth.mfaChallenge}?next=${encodeURIComponent(safeNext)}`, request.url)
    );
  }

  return NextResponse.redirect(new URL(safeNext, request.url));
}
