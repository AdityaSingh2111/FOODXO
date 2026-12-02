// src/features/admin/admin-payments-tabs.tsx
// Mobile (< md) segmented switcher for Single Orders and Subscriptions UTR queues, preserving desktop stack.
"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { ManualUpiQueue } from "@/features/admin/manual-upi-queue";
import { SubscriptionUpiQueue } from "@/features/admin/subscription-upi-queue";
import { useIsBelowMdViewport } from "@/lib/utils/viewport";

import type { PendingManualUpiItemView } from "@/features/admin/manual-upi-queue";
import type { AdminPendingSubscriptionItem } from "@/features/subscriptions/types";

export interface AdminPaymentsTabsProps {
  /** Pending single-order UPI UTR submissions FIFO. */
  readonly initialPayments: readonly PendingManualUpiItemView[];
  /** Pending upfront tiffin subscription UTR submissions FIFO. */
  readonly initialSubscriptions: readonly AdminPendingSubscriptionItem[];
}

/**
 * Groups Single-Order and Tiffin Subscription UTR verification queues under a `44px`
 * segmented 2-tab switcher on mobile (`< 768px`) while keeping both visible on desktop (`md+`).
 */
export function AdminPaymentsTabs({
  initialPayments,
  initialSubscriptions,
}: AdminPaymentsTabsProps) {
  const isBelowMd = useIsBelowMdViewport();

  if (!isBelowMd) {
    return (
      <div className="space-y-8">
        <ManualUpiQueue initialPayments={initialPayments} />
        <SubscriptionUpiQueue initialSubscriptions={initialSubscriptions} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="font-display text-text-primary text-xl font-bold tracking-tight">
        Manual UPI verification queue
      </h1>

      <Tabs defaultValue="orders" className="space-y-3">
        <TabsList className="grid h-auto w-full grid-cols-2">
          <TabsTrigger
            value="orders"
            className="min-h-[var(--control-hit-size)] text-xs font-semibold"
          >
            Single Orders ({initialPayments.length})
          </TabsTrigger>
          <TabsTrigger
            value="subscriptions"
            className="min-h-[var(--control-hit-size)] text-xs font-semibold"
          >
            Subscriptions ({initialSubscriptions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="orders">
          <ManualUpiQueue initialPayments={initialPayments} hideHeader />
        </TabsContent>
        <TabsContent value="subscriptions">
          <SubscriptionUpiQueue initialSubscriptions={initialSubscriptions} hideHeader />
        </TabsContent>
      </Tabs>
    </div>
  );
}
