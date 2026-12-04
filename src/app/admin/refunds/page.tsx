// src/app/admin/refunds/page.tsx
// Non-indexed AAL2 Admin refund queue (Razorpay & Manual UPI) and subscription cancellation calculator.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminGoodwillCreditCard } from "@/features/admin/admin-goodwill-credit-card";
import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";
import { SubscriptionRefundCalculator } from "@/features/admin/subscription-refund-calculator";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listAdminCancellableSubscriptions } from "@/server/domains/operations/admin-ops.service";
import { getWalletRuntimeFlags } from "@/server/domains/operations/operations.service";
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
  const result = await loadProtectedSsr(
    () =>
      Promise.all([
        listAdminUnifiedRefundQueue(),
        listAdminCancellableSubscriptions(),
        getWalletRuntimeFlags().catch(() => ({
          walletEnabled: true,
          promoExpiryDays: 180,
          maxGoodwillCreditPaise: 200_000,
          referralRewardToWallet: true,
        })),
      ]),
    {
      context: "admin.refunds",
      loginNextPath: routes.admin.refunds,
      mfaNextPath: routes.admin.refunds,
    }
  );

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load refund queue"
        description="We could not retrieve refund and subscription cancellation records right now."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const [queue, subscriptions, walletFlags] = result.data;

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

      {walletFlags.walletEnabled ? (
        <AdminGoodwillCreditCard
          maxGoodwillCreditPaise={walletFlags.maxGoodwillCreditPaise}
          promoExpiryDays={walletFlags.promoExpiryDays}
        />
      ) : null}
    </div>
  );
}
