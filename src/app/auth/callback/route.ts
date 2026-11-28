// src/app/auth/callback/route.ts
// Server PKCE OAuth / email-verification callback handler with strict open-redirect sanitization.
import { NextResponse } from "next/server";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { exchangePkceCodeAndCheckAal } from "@/server/auth/session";

import type { NextRequest } from "next/server";

/**
 * Exchanges a one-time PKCE `code` query parameter for a verified Supabase SSR session cookie
 * and redirects strictly to a sanitized relative path (or `/auth/mfa` when AAL2 step-up is needed).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), routes.public.home);

  if (!code) {
    return NextResponse.redirect(
      new URL(`${routes.auth.login}?error=auth_callback_failed`, request.url)
    );
  }

  const outcome = await exchangePkceCodeAndCheckAal(code);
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
