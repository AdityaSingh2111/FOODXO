// src/app/admin/partners/page.tsx
// Non-indexed AAL2 Admin Chef KYC Review Queue route (/admin/partners).
import { routes } from "@/config/routes";
import { PartnerKycQueue } from "@/features/admin/partner-kyc-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPartnerKycQueue } from "@/server/domains/operations/admin-ops.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Chef KYC Review Queue",
  description:
    "Verify applicant FSSAI details, hygiene sign-offs, and provision approved kitchens.",
  canonicalPath: routes.admin.partners,
  noIndex: true,
});

/** Admin Chef KYC onboarding queue (`/admin/partners`), guarded by `aal2` MFA. */
export default async function AdminPartnersPage() {
  const queue = await listPartnerKycQueue();
  return (
    <PartnerKycQueue
      initialApplications={queue.applications}
      storageConfigured={queue.storageConfigured}
    />
  );
}
