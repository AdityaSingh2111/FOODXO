// src/server/domains/payments/payment-reconciler.service.ts
// 15-minute cron reconciliation healing dropped Razorpay webhooks for stale pending payments.
import "server-only";

import {
  applyRazorpayPaymentVerifiedRpc,
  listStalePendingRazorpayPayments,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { notifyRazorpayPaymentConfirmed } from "@/server/domains/payments/razorpay-notifications";
import {
  fetchRazorpayOrderPayments,
  isRazorpayConfigured,
} from "@/server/integrations/payments/razorpay.adapter";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ReconcilePaymentsSummary {
  readonly checked: number;
  readonly reconciled: number;
  readonly failed: number;
  readonly skippedUnconfigured?: boolean | undefined;
}

/**
 * Audits unpaid Razorpay payments aged `5m..24h` against Razorpay Orders API (`<= 25` batch)
 * and atomically settles any captured transactions missed due to dropped webhooks/browser drops.
 */
export async function reconcileStaleRazorpayPayments(
  serviceClient?: TypedSupabaseClient
): Promise<ReconcilePaymentsSummary> {
  if (!isRazorpayConfigured()) {
    return { checked: 0, reconciled: 0, failed: 0, skippedUnconfigured: true };
  }

  const svc = serviceClient ?? createServiceRoleClient();
  const pending = await listStalePendingRazorpayPayments(svc, {
    minAgeMinutes: 5,
    maxAgeHours: 24,
    limit: 25,
  });

  let reconciled = 0;
  let failed = 0;

  for (const payment of pending) {
    if (!payment.razorpay_order_id) continue;
    try {
      const gatewayPayments = await fetchRazorpayOrderPayments(payment.razorpay_order_id);
      const captured = gatewayPayments.find(
        (item) =>
          item.status === "captured" &&
          item.currency.toUpperCase() === "INR" &&
          item.amount === payment.amount_paise &&
          (!item.order_id || item.order_id === payment.razorpay_order_id)
      );
      if (!captured) continue;

      const rpcRes = await applyRazorpayPaymentVerifiedRpc(svc, {
        razorpayOrderId: payment.razorpay_order_id,
        razorpayPaymentId: captured.id,
        amountPaise: captured.amount,
        currency: captured.currency,
        gatewayFeePaise: captured.fee ?? 0,
        gatewayTaxPaise: captured.tax ?? 0,
      });

      if (rpcRes.applied) {
        reconciled += 1;
        await notifyRazorpayPaymentConfirmed(rpcRes, svc);
      }
    } catch {
      failed += 1;
    }
  }

  return {
    checked: pending.length,
    reconciled,
    failed,
  };
}
