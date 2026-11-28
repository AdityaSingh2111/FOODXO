// src/app/auth/signup/page.tsx
// Non-indexed account registration route wired to central routes and safe redirect sanitization.
import { routes } from "@/config/routes";
import { SignupForm } from "@/features/auth/signup-form";
import { readSingleQueryParam, sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Create account",
  description:
    "Create your account to order fresh homemade food from verified neighbourhood chefs.",
  canonicalPath: routes.auth.signup,
  noIndex: true,
});

interface SignupPageProps {
  searchParams: Promise<{
    next?: string | string[] | undefined;
  }>;
}

/**
 * Auth account registration route (`noindex, nofollow`).
 */
export default async function SignupPage({ searchParams }: SignupPageProps) {
  const resolved = await searchParams;
  const safeNext = sanitizeRedirectPath(readSingleQueryParam(resolved.next), routes.public.home);

  return <SignupForm nextPath={safeNext} />;
}
