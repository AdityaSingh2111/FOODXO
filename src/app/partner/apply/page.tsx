// src/app/partner/apply/page.tsx
// Authenticated /partner/apply onboarding route gating login cleanly and loading wizard vs KYC tracker.
import Link from "next/link";

import { Button } from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { PartnerApplyClient } from "@/features/partner/partner-apply-client";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { requireAuthenticatedUser } from "@/server/auth/session";
import {
  getCurrentUserChefApplication,
  getCurrentUserOwnedKitchen,
} from "@/server/domains/kitchens/partner-onboarding.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Home Chef Partner Application",
  description: "Submit your kitchen location, hygiene sign-off, and FSSAI KYC documents.",
  canonicalPath: routes.public.partnerApply,
  noIndex: true,
});

/** Authenticated `/partner/apply` chef onboarding wizard and KYC approval tracker route. */
export default async function PartnerApplyPage() {
  await requireAuthenticatedUser(routes.public.partnerApply);

  const [application, existingKitchen, localities] = await Promise.all([
    getCurrentUserChefApplication(),
    getCurrentUserOwnedKitchen(),
    listActiveLocalities(),
  ]);

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      hasStickyActionBar
      mobileHeader={{
        title: "Chef Application",
        backHref: routes.public.partner,
        backLabel: "Back to partner overview",
        showAccount: false,
      }}
    >
      <div className="space-y-0 lg:space-y-6">
        <div className="hidden flex-wrap items-center justify-between gap-2 lg:flex">
          <Button asChild variant="ghost" size="md" className="px-2">
            <Link href={routes.public.partner}>← Partner overview</Link>
          </Button>
        </div>

        <PartnerApplyClient
          application={application}
          existingKitchen={existingKitchen}
          localities={localities.map((l) => ({
            id: l.id,
            name: l.name,
            city: l.city,
            slug: l.slug,
          }))}
        />
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
