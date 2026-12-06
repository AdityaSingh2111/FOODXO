// src/app/auth/reset-password/page.tsx
// Non-indexed password update route requiring a verified PKCE recovery session.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getVerifiedSessionUser } from "@/server/auth/session";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Choose a new password",
  description: `Set a new password for your ${brandConfig.name} account.`,
  canonicalPath: routes.auth.resetPassword,
  noIndex: true,
});

/** Auth password update route (`noindex, nofollow`). */
export default async function ResetPasswordPage() {
  const verifiedUser = await getVerifiedSessionUser();
  return (
    <ResetPasswordForm hasSession={Boolean(verifiedUser)} userEmail={verifiedUser?.email ?? null} />
  );
}
