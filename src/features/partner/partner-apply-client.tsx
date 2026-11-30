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
  const [submittedApp, setSubmittedApp] = useState<ChefApplicationView | null>(null);
  const activeApplication = submittedApp ?? application;
  const [editing, setEditing] = useState(
    !activeApplication || activeApplication.status === "draft"
  );

  if (activeApplication && activeApplication.status !== "draft" && !editing) {
    return (
      <KycStatusTracker
        application={activeApplication}
        onEditResubmit={() => {
          setSubmittedApp(null);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <ChefOnboardingWizard
      initialApplication={activeApplication}
      localities={localities}
      onSubmitted={(submitted) => {
        setSubmittedApp(submitted);
        setEditing(false);
        router.refresh();
      }}
    />
  );
}
