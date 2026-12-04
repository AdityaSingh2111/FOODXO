// src/app/chef/profile/page.tsx
// Non-indexed Chef Verification & Private Profile portal consolidating PII, KYC docs, and workspace photo.
import { ChefHat } from "lucide-react";

import { SsrLoadFallback } from "@/components/patterns";
import { Button, EmptyState, PendingActionLink } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefProfileEditor } from "@/features/chef/chef-profile-editor";
import { ChefVacationCard } from "@/features/chef/chef-vacation-card";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getChefPrivateProfileAndPendingRequest } from "@/server/domains/kitchens/chef-verification.service";
import { isPartnerKycStorageConfigured } from "@/server/domains/kitchens/partner-onboarding.service";
import { listChefPortalVacations } from "@/server/domains/kitchens/vacations.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Profile, Docs & Verification",
  description: "Update private chef identity details, KYC documents, and kitchen workspace photo.",
  canonicalPath: routes.chef.profile,
  noIndex: true,
});

/** Unified `/chef/profile` verification editor guarded by `ChefPortalLayout`. */
export default async function ChefProfilePage() {
  const [stateResult, vacationState] = await Promise.all([
    loadProtectedSsr(() => getChefPrivateProfileAndPendingRequest(), {
      context: "chef.profile",
      loginNextPath: routes.chef.profile,
    }),
    listChefPortalVacations().catch(() => null),
  ]);

  if (!stateResult.ok) {
    if (stateResult.kind === "not_found") {
      return (
        <EmptyState
          icon={<ChefHat className="size-5" />}
          title="No kitchen profile registered yet"
          description="Complete chef partner onboarding first before managing private verification documents."
          action={
            <Button asChild size="lg" className="min-h-[48px]">
              <PendingActionLink href={routes.chef.dashboard}>← Back to Overview</PendingActionLink>
            </Button>
          }
        />
      );
    }
    return (
      <SsrLoadFallback
        kind={stateResult.kind}
        title="Unable to load verification profile"
        description="We could not retrieve your private verification documents right now. Please try again."
        homeHref={routes.chef.dashboard}
        homeLabel="Chef overview"
      />
    );
  }

  const state = stateResult.data;

  return (
    <div className="space-y-6">
      <ChefProfileEditor initialState={state} storageAvailable={isPartnerKycStorageConfigured()} />
      {vacationState ? <ChefVacationCard initialState={vacationState} /> : null}
    </div>
  );
}
