// src/app/auth/login/page.tsx
// Non-indexed login route rendering the mobile-first sign-in form with sanitized next redirect support.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { LoginForm } from "@/features/auth/login-form";
import { readSingleQueryParam, sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Sign in",
  description: `Sign in to your ${brandConfig.name} account to manage orders, delivery addresses, or home-chef menus.`,
  canonicalPath: routes.auth.login,
  noIndex: true,
});

interface LoginPageProps {
  searchParams: Promise<{
    next?: string | string[] | undefined;
    error?: string | string[] | undefined;
    reason?: string | string[] | undefined;
  }>;
}

/**
 * Auth sign-in route (`noindex, nofollow`).
 */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const resolved = await searchParams;
  const safeNext = sanitizeRedirectPath(readSingleQueryParam(resolved.next), routes.public.home);
  const callbackError = readSingleQueryParam(resolved.error);
  const isSignedOut = readSingleQueryParam(resolved.reason) === "signed_out";

  return (
    <LoginForm nextPath={safeNext} callbackError={callbackError} preferBackFallback={isSignedOut} />
  );
}
