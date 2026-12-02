// src/features/admin/admin-partners-tabs.tsx
// Segmented /admin/partners workspace separating New Applications and Profile & Doc Updates queues.
"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EmptyState, Tabs, TabsContent, TabsList, TabsTrigger, toast } from "@/components/ui";
import { reviewChefVerificationRequestAction } from "@/server/actions/admin-ops.actions";

import { ChefVerificationCard } from "./chef-verification-card";
import { PartnerKycQueue } from "./partner-kyc-queue";

import type { PartnerKycQueueItemView } from "./admin-ops.types";
import type { AdminVerificationRequestItem } from "@/lib/domain/chef-verification.types";

export interface AdminPartnersTabsProps {
  readonly initialApplications: readonly PartnerKycQueueItemView[];
  readonly initialVerificationRequests: readonly AdminVerificationRequestItem[];
  readonly storageConfigured?: boolean | undefined;
}

/** Displays segmented Admin Partner KYC tabs for new applications and post-approval updates. */
export function AdminPartnersTabs({
  initialApplications,
  initialVerificationRequests,
  storageConfigured,
}: AdminPartnersTabsProps) {
  const router = useRouter();
  const [requests, setRequests] = useState<readonly AdminVerificationRequestItem[]>(
    initialVerificationRequests
  );
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const pendingAppsCount = initialApplications.filter((a) => a.status === "submitted").length;

  async function handleReviewRequest(input: {
    readonly requestId: string;
    readonly decision: "approved" | "rejected";
    readonly grantVerifiedBadge: boolean;
    readonly fssaiVerified: boolean;
    readonly approveKitchenPhoto: boolean;
    readonly adminNotes?: string | undefined;
  }) {
    setSubmittingId(input.requestId);
    try {
      const res = await reviewChefVerificationRequestAction(input);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setRequests((prev) => prev.filter((item) => item.id !== input.requestId));
      toast.success(
        input.decision === "approved"
          ? "Chef profile updates verified and applied."
          : "Verification update rejected with feedback."
      );
      router.refresh();
    } catch {
      toast.error("Unable to submit verification decision right now.");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="space-y-0.5 sm:space-y-1">
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Chef KYC Review Queue
        </h1>
        <p className="text-text-secondary hidden text-sm sm:block">
          Review new partner onboarding applications alongside post-approval identity, FSSAI, and
          workspace photo updates.
        </p>
      </header>

      <Tabs defaultValue="applications" className="space-y-4">
        <TabsList className="-mx-4 flex h-auto w-auto scrollbar-none flex-nowrap justify-start gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:w-full sm:flex-wrap sm:px-0">
          <TabsTrigger value="applications" className="min-h-[var(--control-hit-size)] shrink-0">
            New Applications ({pendingAppsCount})
          </TabsTrigger>
          <TabsTrigger value="updates" className="min-h-[var(--control-hit-size)] shrink-0">
            Profile &amp; Doc Updates ({requests.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="applications">
          <PartnerKycQueue
            embedded
            initialApplications={initialApplications}
            storageConfigured={storageConfigured}
          />
        </TabsContent>

        <TabsContent value="updates" className="space-y-4">
          {requests.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="size-5" />}
              title="No pending profile or doc updates"
              description="Approved chefs submitting personal detail edits, missing IDs, or workspace photos appear here."
            />
          ) : (
            requests.map((req) => (
              <ChefVerificationCard
                key={req.id}
                item={req}
                isSubmitting={submittingId === req.id}
                onReview={handleReviewRequest}
              />
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
