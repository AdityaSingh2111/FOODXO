// src/features/admin/admin-payouts-view.tsx
// AAL2 Admin console listing kitchen balances, creating settlement batches, and recording UTR payouts.
"use client";

import { IndianRupee, Landmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, EmptyState } from "@/components/ui";
import { KitchenUnsettledCard } from "@/features/admin/kitchen-unsettled-card";
import { PayoutBatchCard } from "@/features/admin/payout-batch-card";

import type {
  AdminPayoutOverviewView,
  PayoutBatchHistoryItemView,
} from "@/lib/domain/payouts.types";

export interface AdminPayoutsViewProps {
  readonly initialOverview: AdminPayoutOverviewView;
  readonly defaultPeriodStart: string;
  readonly defaultPeriodEnd: string;
}

/** Displays AAL2 unsettled kitchen balances, batch creator, and UTR payment disbursement queue. */
export function AdminPayoutsView({
  initialOverview,
  defaultPeriodStart,
  defaultPeriodEnd,
}: AdminPayoutsViewProps) {
  const router = useRouter();
  const [batches, setBatches] = useState<readonly PayoutBatchHistoryItemView[]>(
    initialOverview.batches
  );

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Chef Payout Settlements
        </h1>
        <p className="text-text-secondary text-sm">
          Compute unsettled kitchen balances, lock period settlement batches, and record verified
          NEFT/UPI bank disbursements under AAL2 enforcement.
        </p>
      </header>

      <section aria-labelledby="admin-unsettled-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="admin-unsettled-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            Unsettled Kitchen Balances
          </h2>
          <Badge variant="neutral" className="tabular-nums">
            {initialOverview.kitchens.length} kitchens
          </Badge>
        </div>

        {initialOverview.kitchens.length === 0 ? (
          <EmptyState
            icon={<IndianRupee className="size-5" />}
            title="No approved kitchens"
            description="Approved home kitchens with verified orders appear here automatically."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {initialOverview.kitchens.map((kitchen) => (
              <KitchenUnsettledCard
                key={kitchen.kitchenId}
                kitchen={kitchen}
                defaultPeriodStart={defaultPeriodStart}
                defaultPeriodEnd={defaultPeriodEnd}
                onBatchCreated={(created) => {
                  setBatches((prev) => [created, ...prev]);
                  router.refresh();
                }}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="admin-payout-batches-heading" className="space-y-3">
        <h2
          id="admin-payout-batches-heading"
          className="font-display text-text-primary text-lg font-bold"
        >
          Settlement Batches
        </h2>

        {batches.length === 0 ? (
          <EmptyState
            icon={<Landmark className="size-5" />}
            title="No payout batches created yet"
            description="Create a settlement batch from any kitchen with unsettled balance above."
          />
        ) : (
          <div className="space-y-3">
            {batches.map((batch) => (
              <PayoutBatchCard
                key={batch.id}
                batch={batch}
                onMarkedPaid={(updated) => {
                  setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
                  router.refresh();
                }}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
