// src/app/auth/forgot-password/page.tsx
// Non-indexed password reset request route.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Reset password",
  description: `Request a password reset link for your ${brandConfig.name} account.`,
  canonicalPath: routes.auth.forgotPassword,
  noIndex: true,
});

/** Auth forgot-password route (`noindex, nofollow`). */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
