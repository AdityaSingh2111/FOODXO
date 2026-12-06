// src/server/domains/payments/razorpay-refund-gateway.helper.ts
// Gateway claim-locked Razorpay Refunds API execution, reconciliation, and clawback helper.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  applyRazorpayRefundProcessedRpc,
  claimGatewayRefundAttempt,
  insertAuditLog,
  reloadRefundById,
  updateRefundGatewayTracking,
} from "@/server/data/repositories";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { notifyRazorpayRefundProcessed } from "@/server/domains/payments/razorpay-notifications";
import { resolvePaidTotalForClawback } from "@/server/domains/payments/refund-capacity.helper";
import {
  recordClawbackIfSettled,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-execution.helpers";
import { createRazorpayRefund } from "@/server/integrations/payments/razorpay.adapter";

import type { Tables } from "@/server/data/database.types";
import type { RefundExecutionContext } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function buildGatewaySummary(
  ctx: RefundExecutionContext,
  row: Tables<"refunds">,
  clawbackRecorded: boolean
): RefundOutcomeSummary {
  return {
    refundId: row.id,
    targetType: ctx.targetType,
    targetId: ctx.targetId,
    rail: "razorpay",
    status: row.status,
    providerRefundId: row.provider_refund_id,
    providerRefundStatus: row.provider_refund_status,
    amountPaise: row.amount_paise,
    clawbackRecorded,
  };
}

/**
 * Atomically claims, executes, and reconciles a Razorpay gateway refund row,
 * repairing orphaned `approved` + `provider_refund_status = 'processed'` rows cleanly.
 */
export async function executeRazorpayGatewayBranch(input: {
  readonly svc: TypedSupabaseClient;
  readonly ctx: RefundExecutionContext;
  readonly refundRow: Tables<"refunds">;
  readonly adminId: string;
}): Promise<RefundOutcomeSummary> {
  const { svc, ctx, adminId } = input;
  let refundRow = input.refundRow;
  const rzpPaymentId = ctx.payment.razorpay_payment_id!;
  const paidTotalPaise = resolvePaidTotalForClawback(ctx);

  // Repair orphaned rows where Razorpay returned processed before DB settlement RPC finished.
  if (
    refundRow.provider_refund_id &&
    refundRow.status === "approved" &&
    refundRow.provider_refund_status === "processed"
  ) {
    const rpcRes = await applyRazorpayRefundProcessedRpc(svc, {
      razorpayPaymentId: rzpPaymentId,
      razorpayRefundId: refundRow.provider_refund_id,
      amountPaise: refundRow.amount_paise,
      status: "processed",
    });
    if (rpcRes.applied) {
      scheduleAfterTask(async () => {
        await notifyRazorpayRefundProcessed(rpcRes, svc);
      });
    }
    const clawbackRecorded = await recordClawbackIfSettled(svc, {
      targetType: ctx.targetType,
      targetId: ctx.targetId,
      referenceLabel: ctx.referenceNumber,
      paidTotalPaise,
      refundId: refundRow.id,
      refundAmountPaise: refundRow.amount_paise,
      adminId,
    });
    return {
      ...buildGatewaySummary(ctx, refundRow, clawbackRecorded),
      status: "processed",
      providerRefundStatus: "processed",
    };
  }

  if (
    refundRow.provider_refund_id &&
    (refundRow.status === "processed" || refundRow.provider_refund_status === "pending")
  ) {
    return buildGatewaySummary(ctx, refundRow, false);
  }

  if (!refundRow.provider_refund_id) {
    const claimed = await claimGatewayRefundAttempt(svc, refundRow.id);
    if (!claimed) {
      const latest = await reloadRefundById(svc, refundRow.id);
      if (latest?.provider_refund_id) {
        return buildGatewaySummary(ctx, latest, false);
      }
      throw new AppError("CONFLICT", "Refund execution is already in progress for this record.");
    }
    refundRow = claimed;
  }

  let gatewayRes;
  try {
    gatewayRes = await createRazorpayRefund({
      razorpayPaymentId: rzpPaymentId,
      amountPaise: refundRow.amount_paise,
      receipt: refundRow.id,
      notes: { refund_id: refundRow.id, target_type: ctx.targetType, target_id: ctx.targetId },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message.slice(0, 300) : "Razorpay refund error.";
    await updateRefundGatewayTracking(svc, {
      refundId: refundRow.id,
      providerRefundStatus: "failed",
      failureReason: msg,
    }).catch(() => undefined);
    await insertAuditLog(svc, {
      actorId: adminId,
      actorRole: "admin",
      action: "admin.refund.gateway_error",
      entityType: "refunds",
      entityId: refundRow.id,
      metadata: { target_type: ctx.targetType, target_id: ctx.targetId, error: msg },
    }).catch(() => undefined);
    throw error;
  }

  // Persist pending tracking first; only `applyRazorpayRefundProcessedRpc` may promote status to `processed`.
  await updateRefundGatewayTracking(svc, {
    refundId: refundRow.id,
    providerRefundId: gatewayRes.id,
    providerRefundStatus: "pending",
    failureReason: null,
  });

  let finalStatus: Tables<"refunds">["status"] = "approved";
  if (gatewayRes.status === "processed") {
    const rpcRes = await applyRazorpayRefundProcessedRpc(svc, {
      razorpayPaymentId: rzpPaymentId,
      razorpayRefundId: gatewayRes.id,
      amountPaise: refundRow.amount_paise,
      status: "processed",
    });
    finalStatus = "processed";
    scheduleAfterTask(async () => {
      await notifyRazorpayRefundProcessed(rpcRes, svc);
    });
  } else {
    scheduleAfterTask(async () => {
      await notifyRazorpayRefundProcessed(
        {
          applied: true,
          refundId: refundRow.id,
          status: "pending",
          targetType: ctx.targetType,
          targetId: ctx.targetId,
          customerId: ctx.customerId,
          amountPaise: refundRow.amount_paise,
        },
        svc
      );
    });
  }

  await insertAuditLog(svc, {
    actorId: adminId,
    actorRole: "admin",
    action: "admin.refund.executed",
    entityType: "refunds",
    entityId: refundRow.id,
    metadata: {
      rail: "razorpay",
      target_type: ctx.targetType,
      target_id: ctx.targetId,
      provider_refund_id: gatewayRes.id,
      provider_status: gatewayRes.status,
      amount_paise: refundRow.amount_paise,
    },
  });

  const clawbackRecorded = await recordClawbackIfSettled(svc, {
    targetType: ctx.targetType,
    targetId: ctx.targetId,
    referenceLabel: ctx.referenceNumber,
    paidTotalPaise,
    refundId: refundRow.id,
    refundAmountPaise: refundRow.amount_paise,
    adminId,
  });

  return {
    refundId: refundRow.id,
    targetType: ctx.targetType,
    targetId: ctx.targetId,
    rail: "razorpay",
    status: finalStatus,
    providerRefundId: gatewayRes.id,
    providerRefundStatus: gatewayRes.status,
    amountPaise: refundRow.amount_paise,
    clawbackRecorded,
  };
}
