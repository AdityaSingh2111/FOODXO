// src/features/partner/partner-apply-client.tsx
// Coordinates switching cleanly between KycStatusTracker and ChefOnboardingWizard on /partner/apply.
"use client";

import { ChefHat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";

import { ChefOnboardingWizard } from "./chef-onboarding-wizard";
import { KycStatusTracker } from "./kyc-status-tracker";

import type { ChefApplicationView, PartnerLocalityOption } from "./types";

export interface ExistingPartnerKitchenView {
  readonly id: string;
  readonly displayName: string;
  readonly status: string;
}

export interface PartnerApplyClientProps {
  readonly application: ChefApplicationView | null;
  readonly existingKitchen?: ExistingPartnerKitchenView | null | undefined;
  readonly storageAvailable?: boolean | undefined;
  readonly localities: readonly PartnerLocalityOption[];
}

/** Switches between the live KYC approval tracker, existing-kitchen guard, and editable 4-step wizard. */
export function PartnerApplyClient({
  application,
  existingKitchen = null,
  storageAvailable = true,
  localities,
}: PartnerApplyClientProps) {
  const router = useRouter();
  const [submittedApp, setSubmittedApp] = useState<ChefApplicationView | null>(null);
  const activeApplication = submittedApp ?? application;
  const [editing, setEditing] = useState(
    !activeApplication || activeApplication.status === "draft"
  );

  if (!activeApplication && existingKitchen) {
    return (
      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="text-xl">{existingKitchen.displayName}</CardTitle>
          <p className="text-text-secondary text-sm">
            Your account already manages a registered kitchen. Each account can operate one home
            kitchen on the platform.
          </p>
        </CardHeader>
        <CardContent>
          <Button asChild size="md">
            <Link href={routes.chef.dashboard}>
              <ChefHat aria-hidden="true" className="size-4" />
              <span>Open Chef Portal</span>
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (activeApplication && activeApplication.status !== "draft" && !editing) {
    return (
      <KycStatusTracker
        application={activeApplication}
        onEditResubmit={() => {
          if (activeApplication.status !== "changes_requested") {
            return;
          }
          setSubmittedApp(null);
          setEditing(true);
        }}
      />
    );
  }

  return (
    <ChefOnboardingWizard
      initialApplication={activeApplication}
      storageAvailable={storageAvailable}
      localities={localities}
      onSubmitted={(submitted) => {
        setSubmittedApp(submitted);
        setEditing(false);
        router.refresh();
      }}
    />
  );
}
