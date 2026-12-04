// src/app/admin/payments/page.tsx
// Non-indexed AAL2 Admin Manual UPI UTR verification queue route (/admin/payments).
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AdminPaymentsTabs } from "@/features/admin/admin-payments-tabs";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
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
  const result = await loadProtectedSsr(
    () => Promise.all([listPendingManualUpiQueueForAdmin(), listSubmittedSubscriptionsForAdmin()]),
    {
      context: "admin.payments",
      loginNextPath: routes.admin.payments,
      mfaNextPath: routes.admin.payments,
    }
  );

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load payments verification queue"
        description="We could not retrieve pending UTR submissions right now. Please try again."
        homeHref={routes.admin.dashboard}
        homeLabel="Admin overview"
      />
    );
  }

  const [pending, pendingSubscriptions] = result.data;

  return (
    <AdminPaymentsTabs
      initialPayments={pending.flatMap((entry) =>
        entry.order_id
          ? [
              {
                id: entry.id,
                orderId: entry.order_id,
                orderNumber: entry.orders?.order_number ?? entry.order_id.slice(0, 8),
                amountPaise: entry.amount_paise,
                status: entry.status,
                submittedUtr: entry.submitted_utr,
                utrSubmittedAt: entry.utr_submitted_at,
              },
            ]
          : []
      )}
      initialSubscriptions={pendingSubscriptions}
    />
  );
}
