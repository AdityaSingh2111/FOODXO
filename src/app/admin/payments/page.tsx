// src/app/admin/payments/page.tsx
// Non-indexed AAL2 Admin Manual UPI UTR verification queue route (/admin/payments).
import { routes } from "@/config/routes";
import { ManualUpiQueue } from "@/features/admin/manual-upi-queue";
import { SubscriptionUpiQueue } from "@/features/admin/subscription-upi-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPendingManualUpiQueueForAdmin } from "@/server/domains/payments/payments.service";
import { listSubmittedSubscriptionsForAdmin } from "@/server/domains/subscriptions/subscriptions.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Manual UPI Queue",
  description: "Verify or reject submitted 12-digit UPI UTR references under AAL2 enforcement.",
  canonicalPath: routes.admin.payments,
  noIndex: true,
});

/**
 * Admin manual UPI verification queue (`/admin/payments`).
 */
export default async function AdminPaymentsQueuePage() {
  const [pending, pendingSubscriptions] = await Promise.all([
    listPendingManualUpiQueueForAdmin(),
    listSubmittedSubscriptionsForAdmin(),
  ]);

  return (
    <div className="space-y-8">
      <ManualUpiQueue
        initialPayments={pending.map((entry) => ({
          id: entry.id,
          orderId: entry.order_id,
          orderNumber: entry.orders?.order_number ?? entry.order_id.slice(0, 8),
          amountPaise: entry.amount_paise,
          status: entry.status,
          submittedUtr: entry.submitted_utr,
          utrSubmittedAt: entry.utr_submitted_at,
        }))}
      />

      <SubscriptionUpiQueue initialSubscriptions={pendingSubscriptions} />
    </div>
  );
}
