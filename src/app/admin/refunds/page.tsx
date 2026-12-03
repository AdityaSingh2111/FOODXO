// src/app/admin/refunds/page.tsx
// Non-indexed AAL2 Admin manual four-state refund queue and subscription cancellation calculator (/admin/refunds).
import { routes } from "@/config/routes";
import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";
import { SubscriptionRefundCalculator } from "@/features/admin/subscription-refund-calculator";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listAdminCancellableSubscriptions } from "@/server/domains/operations/admin-ops.service";
import { listPendingManualRefundQueueForAdmin } from "@/server/domains/payments/refunds.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Manual Refunds & Cancellations",
  description:
    "Approve/reject single-order manual refunds and execute pro-rata subscription cancellations under AAL2 enforcement.",
  canonicalPath: routes.admin.refunds,
  noIndex: true,
});

/** Admin manual refund queue & pro-rata subscription cancellation calculator (`/admin/refunds`). */
export default async function AdminRefundsQueuePage() {
  const [pending, subscriptions] = await Promise.all([
    listPendingManualRefundQueueForAdmin(),
    listAdminCancellableSubscriptions(),
  ]);

  return (
    <div className="space-y-8">
      <ManualRefundQueue
        initialRefunds={pending.flatMap((entry) =>
          entry.order_id
            ? [
                {
                  id: entry.id,
                  orderId: entry.order_id,
                  orderNumber: entry.orders?.order_number ?? entry.order_id.slice(0, 8),
                  paymentId: entry.payment_id,
                  paymentUtr: entry.payments?.submitted_utr ?? null,
                  amountPaise: entry.amount_paise,
                  status: entry.status,
                  reasonCode: entry.reason_code,
                  reasonNote: entry.reason_note,
                  createdAt: entry.created_at,
                },
              ]
            : []
        )}
      />

      <SubscriptionRefundCalculator initialSubscriptions={subscriptions} />
    </div>
  );
}
