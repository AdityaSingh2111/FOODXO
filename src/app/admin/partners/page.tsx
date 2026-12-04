// src/app/admin/partners/page.tsx
// Non-indexed AAL2 Admin Chef KYC & Profile Verification Review Queue route (/admin/partners).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminPartnersTabs } from "@/features/admin/admin-partners-tabs";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listAdminVerificationRequests } from "@/server/domains/kitchens/chef-verification.service";
import { listPartnerKycQueue } from "@/server/domains/operations/admin-ops.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Chef KYC Review Queue",
  description:
    "Verify applicant FSSAI details, private KYC documents, and post-approval kitchen updates.",
  canonicalPath: routes.admin.partners,
  noIndex: true,
});

/** Admin Chef KYC onboarding & verification updates queue (`/admin/partners`), guarded by `aal2` MFA. */
export default async function AdminPartnersPage() {
  const result = await loadProtectedSsr(
    () => Promise.all([listPartnerKycQueue(), listAdminVerificationRequests()]),
    {
      context: "admin.partners",
      loginNextPath: routes.admin.partners,
      mfaNextPath: routes.admin.partners,
    }
  );

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load Chef KYC queue"
        description="We could not retrieve chef onboarding or verification updates right now. Please retry."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const [queue, verificationQueue] = result.data;

  return (
    <AdminPartnersTabs
      initialApplications={queue.applications}
      initialVerificationRequests={verificationQueue.requests}
      storageConfigured={queue.storageConfigured && verificationQueue.storageConfigured}
    />
  );
}
