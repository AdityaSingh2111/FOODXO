// src/features/admin/partner-kyc-queue.tsx
// Tabbed AAL2 Admin Chef KYC Review Queue connecting to reviewPartnerApplicationAction.
"use client";

import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EmptyState, Tabs, TabsContent, TabsList, TabsTrigger, toast } from "@/components/ui";
import { reviewPartnerApplicationAction } from "@/server/actions/admin-ops.actions";

import { PartnerKycCard } from "./partner-kyc-card";

import type { PartnerKycQueueItemView } from "./admin-ops.types";
import type { ChefApplicationStatus } from "@/lib/validation";

export interface PartnerKycQueueProps {
  readonly initialApplications: readonly PartnerKycQueueItemView[];
  readonly storageConfigured?: boolean | undefined;
  readonly embedded?: boolean | undefined;
}

const FILTER_TABS: ReadonlyArray<{
  readonly value: ChefApplicationStatus;
  readonly label: string;
}> = [
  { value: "submitted", label: "Pending Review" },
  { value: "changes_requested", label: "Changes Requested" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

/** Displays filterable Chef KYC applications with atomic approval, PII matching, and badge grant. */
export function PartnerKycQueue({ initialApplications, embedded = false }: PartnerKycQueueProps) {
  const router = useRouter();
  const [apps, setApps] = useState<readonly PartnerKycQueueItemView[]>(initialApplications);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  async function handleDecision(
    applicationId: string,
    decision: "approved" | "changes_requested" | "rejected",
    note: string,
    options?: {
      readonly grantVerifiedBadge?: boolean | undefined;
      readonly fssaiVerified?: boolean | undefined;
    }
  ) {
    setSubmittingId(applicationId);
    try {
      const payload =
        decision === "approved"
          ? {
              applicationId,
              decision: "approved" as const,
              ...(note ? { note } : {}),
              grantVerifiedBadge: Boolean(options?.grantVerifiedBadge),
              fssaiVerified: Boolean(options?.fssaiVerified),
            }
          : { applicationId, decision, note };

      const res = await reviewPartnerApplicationAction(payload);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }

      setApps((prev) =>
        prev.map((app) =>
          app.id === applicationId
            ? {
                ...app,
                status: decision,
                adminNote: note || null,
                createdKitchenId: res.data.created_kitchen_id,
              }
            : app
        )
      );
      toast.success(
        decision === "approved"
          ? "Chef application approved and home kitchen provisioned."
          : decision === "changes_requested"
            ? "Requested updates from applicant."
            : "Chef partner application rejected."
      );
      router.refresh();
    } catch {
      toast.error("Unable to submit review decision right now.");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      {!embedded ? (
        <header className="space-y-0.5 sm:space-y-1">
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Chef KYC Review Queue
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            Inspect FSSAI registrations, hygiene sign-offs, and KYC uploads before activating new
            home kitchens.
          </p>
        </header>
      ) : null}

      <Tabs defaultValue="submitted" className="space-y-3 sm:space-y-4">
        <TabsList className="-mx-4 flex h-auto w-auto scrollbar-none flex-nowrap justify-start gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:w-full sm:flex-wrap sm:px-0">
          {FILTER_TABS.map((tab) => {
            const count = apps.filter((a) => a.status === tab.value).length;
            return (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="min-h-[var(--control-hit-size)] shrink-0"
              >
                {tab.label} ({count})
              </TabsTrigger>
            );
          })}
        </TabsList>

        {FILTER_TABS.map((tab) => {
          const matching = apps.filter((a) => a.status === tab.value);
          return (
            <TabsContent key={tab.value} value={tab.value} className="space-y-4">
              {matching.length === 0 ? (
                <EmptyState
                  icon={<Users className="size-5" />}
                  title={`No applications in "${tab.label}"`}
                  description="New chef onboarding submissions and updates appear here automatically."
                />
              ) : (
                matching.map((app) => (
                  <PartnerKycCard
                    key={app.id}
                    item={app}
                    isSubmitting={submittingId === app.id}
                    onDecision={handleDecision}
                  />
                ))
              )}
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}
