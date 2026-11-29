// src/app/auth/mfa/page.tsx
// Non-indexed AAL2 TOTP MFA enrollment and challenge route verifying session status server-side.
import { redirect } from "next/navigation";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { MfaChallenge } from "@/features/auth/mfa-challenge";
import { readSingleQueryParam, sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getServerMfaStatus } from "@/server/auth/session";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Two-factor verification",
  description: `Verify or enrol your TOTP authenticator code to complete ${brandConfig.name} AAL2 sign-in.`,
  canonicalPath: routes.auth.mfaChallenge,
  noIndex: true,
});

interface MfaPageProps {
  searchParams: Promise<{
    next?: string | string[] | undefined;
  }>;
}

/**
 * Server entry enforcing authentication before rendering TOTP enrollment or challenge UI.
 */
export default async function MfaPage({ searchParams }: MfaPageProps) {
  const resolved = await searchParams;
  const safeNext = sanitizeRedirectPath(
    readSingleQueryParam(resolved.next),
    routes.admin.dashboard
  );

  const mfaStatus = await getServerMfaStatus();
  if (!mfaStatus.authenticated) {
    redirect(`${routes.auth.login}?next=${encodeURIComponent(safeNext)}`);
  }

  if (mfaStatus.isAlreadyAal2) {
    redirect(safeNext);
  }

  return (
    <MfaChallenge
      initialMode={mfaStatus.verifiedTotpFactorId ? "challenge" : "enroll"}
      existingFactorId={mfaStatus.verifiedTotpFactorId}
      nextPath={safeNext}
    />
  );
}
