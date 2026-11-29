// src/features/partner/partner-apply-client.tsx
// Coordinates switching cleanly between KycStatusTracker and ChefOnboardingWizard on /partner/apply.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ChefOnboardingWizard } from "./chef-onboarding-wizard";
import { KycStatusTracker } from "./kyc-status-tracker";

import type { ChefApplicationView, PartnerLocalityOption } from "./types";

export interface PartnerApplyClientProps {
  readonly application: ChefApplicationView | null;
  readonly localities: readonly PartnerLocalityOption[];
}

/** Switches between the live KYC approval tracker and editable 4-step application wizard. */
export function PartnerApplyClient({ application, localities }: PartnerApplyClientProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(!application || application.status === "draft");

  if (application && application.status !== "draft" && !editing) {
    return <KycStatusTracker application={application} onEditResubmit={() => setEditing(true)} />;
  }

  return (
    <ChefOnboardingWizard
      initialApplication={application}
      localities={localities}
      onSubmitted={() => {
        setEditing(false);
        router.refresh();
      }}
    />
  );
}
