// src/app/admin/refunds/page.tsx
// Non-indexed AAL2 Admin refund queue (Razorpay & Manual UPI) and subscription cancellation calculator.
import { routes } from "@/config/routes";
import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";
import { SubscriptionRefundCalculator } from "@/features/admin/subscription-refund-calculator";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listAdminCancellableSubscriptions } from "@/server/domains/operations/admin-ops.service";
import { listAdminUnifiedRefundQueue } from "@/server/domains/payments/razorpay-refund.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Refunds & Cancellations",
  description:
    "Execute automated Razorpay refunds, verify manual UPI refunds, and cancel subscriptions under AAL2.",
  canonicalPath: routes.admin.refunds,
  noIndex: true,
});

/** Admin unified refund queue & pro-rata subscription cancellation calculator (`/admin/refunds`). */
export default async function AdminRefundsQueuePage() {
  const [queue, subscriptions] = await Promise.all([
    listAdminUnifiedRefundQueue(),
    listAdminCancellableSubscriptions(),
  ]);

  return (
    <div className="space-y-8">
      <ManualRefundQueue
        initialRefunds={queue.map((entry) => ({
          id: entry.id,
          orderId: entry.targetId,
          orderNumber: entry.targetNumber,
          targetType: entry.targetType,
          paymentId: entry.paymentId,
          paymentRail: entry.paymentRail,
          paymentUtr: entry.paymentUtr,
          razorpayPaymentId: entry.razorpayPaymentId,
          paidAmountPaise: entry.paidAmountPaise,
          alreadyRefundedPaise: entry.alreadyRefundedPaise,
          refundableRemainingPaise: entry.refundableRemainingPaise,
          amountPaise: entry.amountPaise,
          status: entry.status,
          providerRefundId: entry.providerRefundId,
          providerRefundStatus: entry.providerRefundStatus,
          failureReason: entry.failureReason,
          reasonCode: entry.reasonCode,
          reasonNote: entry.reasonNote,
          createdAt: entry.createdAt,
        }))}
      />

      <SubscriptionRefundCalculator initialSubscriptions={subscriptions} />
    </div>
  );
}
