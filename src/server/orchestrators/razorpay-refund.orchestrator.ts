// src/server/orchestrators/razorpay-refund.orchestrator.ts
// Cross-domain orchestrator coordinating AAL2 subscription cancellation with automated Razorpay refunds.
import "server-only";

import { cancelSubscriptionAdminSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  createRequestedSubscriptionRefundRow,
  getRefundTargetContext,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { cancelSubscriptionWithRefund } from "@/server/domains/operations/admin-ops.service";
import { executeAdminRefund } from "@/server/domains/payments/razorpay-refund.service";

import type { CancelSubscriptionAdminRpcResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface CancelSubscriptionWithGatewayResult extends CancelSubscriptionAdminRpcResult {
  readonly gatewayRefund?: {
    readonly refundId: string;
    readonly providerRefundId: string | null;
    readonly status: string;
  };
}

/**
 * Cancels a tiffin subscription via `admin-ops.service` and, when a verified Razorpay payment exists,
 * initiates an automated Razorpay API refund (preserving queued fallback on transient errors).
 */
export async function cancelSubscriptionWithAutoRefund(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<CancelSubscriptionWithGatewayResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const cancelled = await cancelSubscriptionWithRefund(input, db);
  if (cancelled.refund_paise <= 0) {
    return cancelled;
  }

  const parsed = cancelSubscriptionAdminSchema.parse(input);
  const destination = parsed.destination ?? "original_source";
  const svc = serviceClient ?? createServiceRoleClient();
  const ctx = await getRefundTargetContext(svc, {
    targetType: "subscription",
    targetId: cancelled.subscription_id,
  });
  const isRazorpay = Boolean(
    ctx && ctx.payment.payment_method === "razorpay" && ctx.payment.razorpay_payment_id
  );
  if (!ctx) {
    return cancelled;
  }

  if (destination !== "wallet_credits" && !isRazorpay) {
    const queued = await createRequestedSubscriptionRefundRow(svc, {
      subscriptionId: cancelled.subscription_id,
      paymentId: ctx.payment.id,
      amountPaise: cancelled.refund_paise,
      requestedBy: ctx.customerId,
      reasonCode: "customer_cancelled",
      reasonNote: `Pro-rata subscription cancellation (${cancelled.subscription_number})`,
      idempotencyKey: `sub-cancel-upi-${cancelled.subscription_id}`,
    });
    return {
      ...cancelled,
      gatewayRefund: {
        refundId: queued.id,
        providerRefundId: null,
        status: queued.status,
      },
    };
  }

  const gatewayOutcome = await executeAdminRefund(
    {
      targetType: "subscription",
      targetId: cancelled.subscription_id,
      amountPaise: cancelled.refund_paise,
      ...(destination === "wallet_credits" ? { destination: "wallet_credits" as const } : {}),
      reasonCode: "customer_cancelled",
      reasonNote: `Pro-rata subscription cancellation (${cancelled.subscription_number})`,
      adminNotes: cancelled.admin_note,
      idempotencyKey:
        destination === "wallet_credits"
          ? `sub-cancel-wallet-${cancelled.subscription_id}`
          : `sub-cancel-rzp-${cancelled.subscription_id}`,
    },
    db,
    svc
  );

  return {
    ...cancelled,
    gatewayRefund: {
      refundId: gatewayOutcome.refundId,
      providerRefundId: gatewayOutcome.providerRefundId,
      status: gatewayOutcome.providerRefundStatus ?? gatewayOutcome.status,
    },
  };
}
