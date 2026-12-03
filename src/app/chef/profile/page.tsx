// src/app/chef/profile/page.tsx
// Non-indexed Chef Verification & Private Profile portal consolidating PII, KYC docs, and workspace photo.
import { ChefHat } from "lucide-react";

import { Button, EmptyState, PendingActionLink } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefProfileEditor } from "@/features/chef/chef-profile-editor";
import { ChefVacationCard } from "@/features/chef/chef-vacation-card";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  let state: Awaited<ReturnType<typeof getChefPrivateProfileAndPendingRequest>> | null = null;
  let vacationState: Awaited<ReturnType<typeof listChefPortalVacations>> | null = null;
  try {
    [state, vacationState] = await Promise.all([
      getChefPrivateProfileAndPendingRequest(),
      listChefPortalVacations().catch(() => null),
    ]);
  } catch {
    state = null;
  }

  if (!state) {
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
    <div className="space-y-6">
      <ChefProfileEditor initialState={state} storageAvailable={isPartnerKycStorageConfigured()} />
      {vacationState ? <ChefVacationCard initialState={vacationState} /> : null}
    </div>
  );
}
