// src/app/admin/partners/page.tsx
// Non-indexed AAL2 Admin Chef KYC & Profile Verification Review Queue route (/admin/partners).
import { routes } from "@/config/routes";
import { AdminPartnersTabs } from "@/features/admin/admin-partners-tabs";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  const [queue, verificationQueue] = await Promise.all([
    listPartnerKycQueue(),
    listAdminVerificationRequests(),
  ]);

  return (
    <AdminPartnersTabs
      initialApplications={queue.applications}
      initialVerificationRequests={verificationQueue.requests}
      storageConfigured={queue.storageConfigured && verificationQueue.storageConfigured}
    />
  );
}
