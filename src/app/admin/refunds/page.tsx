// src/app/admin/refunds/page.tsx
// Non-indexed AAL2 Admin manual four-state refund workflow queue route (/admin/refunds).
import { routes } from "@/config/routes";
import { ManualRefundQueue } from "@/features/admin/manual-refund-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPendingManualRefundQueueForAdmin } from "@/server/domains/payments/refunds.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Manual Refunds Queue",
  description:
    "Approve, reject, or record processed bank disbursements for manual refund requests.",
  canonicalPath: routes.admin.refunds,
  noIndex: true,
});

/**
 * Admin manual refund queue (`/admin/refunds`).
 */
export default async function AdminRefundsQueuePage() {
  const pending = await listPendingManualRefundQueueForAdmin();

  return (
    <ManualRefundQueue
      initialRefunds={pending.map((entry) => ({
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
      }))}
    />
  );
}
