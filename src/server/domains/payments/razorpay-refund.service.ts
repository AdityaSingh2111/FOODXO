// src/server/domains/payments/razorpay-refund.service.ts
// AAL2-gated unified refund execution service for Razorpay API refunds, Manual UPI, and clawbacks.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { adminExecuteRefundSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  applyRazorpayRefundProcessedRpc,
  getRefundTargetContext,
  insertAuditLog,
  listUnifiedAdminRefundQueue,
  updateRefundGatewayTracking,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { notifyRazorpayRefundProcessed } from "@/server/domains/payments/razorpay-notifications";
import {
  ensureApprovedGatewayRefundRow,
  executeManualUpiRefundBranch,
  recordClawbackIfSettled,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-execution.helpers";
import {
  assertRefundExecutionCapacity,
  executeInstantWalletRefundBranch,
} from "@/server/domains/payments/wallet-refund.helper";
import { createRazorpayRefund } from "@/server/integrations/payments/razorpay.adapter";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { Tables } from "@/server/data/database.types";
import type { UnifiedRefundQueueRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type ExecuteAdminRefundResult = RefundOutcomeSummary;

/** Lists pending & failed order/subscription refunds across Razorpay and Manual UPI rails under AAL2. */
export async function listAdminUnifiedRefundQueue(
  client?: TypedSupabaseClient
): Promise<UnifiedRefundQueueRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  return listUnifiedAdminRefundQueue(db);
}

/**
 * Executes an `aal2` admin refund with rate limiting, cumulative cap enforcement,
 * Razorpay API execution (or Manual UPI fallback), webhook/ledger reconciliation, and clawbacks.
 */
export async function executeAdminRefund(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<ExecuteAdminRefundResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  await enforceActionRateLimit(
    { key: `payments:rzp_refund:admin:${actor.userId}`, limit: 20, windowSeconds: 300 },
    "Too many refund executions. Please wait briefly before retrying."
  );

  const parsed = adminExecuteRefundSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const ctx = await getRefundTargetContext(svc, {
    targetType: parsed.targetType,
    targetId: parsed.targetId,
  });
  if (!ctx) {
    throw new AppError("NOT_FOUND", "Verified payment for refund target was not found.");
  }

  const existingRow = parsed.refundId
    ? (ctx.existingRefunds.find((r) => r.id === parsed.refundId) ?? null)
    : null;
  if (parsed.refundId && !existingRow) {
    throw new AppError("NOT_FOUND", "Requested refund row does not belong to target payment.");
  }

  const amountPaise = existingRow?.amount_paise ?? parsed.amountPaise ?? 0;
  const destination = parsed.destination ?? "original_source";
  assertRefundExecutionCapacity({ ctx, existingRow, amountPaise, destination });

  if (destination === "wallet_credits") {
    return executeInstantWalletRefundBranch({
      svc,
      ctx,
      existingRow,
      amountPaise,
      adminId: actor.userId,
      reasonCode: parsed.reasonCode,
      reasonNote: parsed.reasonNote,
      adminNotes: parsed.adminNotes,
      idempotencyKey: parsed.idempotencyKey,
    });
  }

  const isRazorpayRail =
    ctx.payment.payment_method === "razorpay" && Boolean(ctx.payment.razorpay_payment_id);

  if (!isRazorpayRail) {
    return executeManualUpiRefundBranch({
      db,
      svc,
      ctx,
      existingRow,
      amountPaise,
      adminId: actor.userId,
      reasonCode: parsed.reasonCode,
      reasonNote: parsed.reasonNote,
      externalRefundReference: parsed.externalRefundReference,
      adminNotes: parsed.adminNotes,
      idempotencyKey: parsed.idempotencyKey,
    });
  }

  const refundRow = await ensureApprovedGatewayRefundRow({
    db,
    svc,
    ctx,
    existingRow,
    amountPaise,
    adminId: actor.userId,
    reasonCode: parsed.reasonCode,
    reasonNote: parsed.reasonNote,
    adminNotes: parsed.adminNotes,
    idempotencyKey: parsed.idempotencyKey,
  });

  if (
    refundRow.provider_refund_id &&
    (refundRow.provider_refund_status === "processed" ||
      refundRow.provider_refund_status === "pending")
  ) {
    return {
      refundId: refundRow.id,
      targetType: ctx.targetType,
      targetId: ctx.targetId,
      rail: "razorpay",
      status: refundRow.status,
      providerRefundId: refundRow.provider_refund_id,
      providerRefundStatus: refundRow.provider_refund_status,
      amountPaise: refundRow.amount_paise,
      clawbackRecorded: false,
    };
  }

  let gatewayRes;
  try {
    gatewayRes = await createRazorpayRefund({
      razorpayPaymentId: ctx.payment.razorpay_payment_id!,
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
      actorId: actor.userId,
      actorRole: "admin",
      action: "admin.refund.gateway_error",
      entityType: "refunds",
      entityId: refundRow.id,
      metadata: { target_type: ctx.targetType, target_id: ctx.targetId, error: msg },
    }).catch(() => undefined);
    throw error;
  }

  await updateRefundGatewayTracking(svc, {
    refundId: refundRow.id,
    providerRefundId: gatewayRes.id,
    providerRefundStatus: gatewayRes.status,
    failureReason: null,
  });

  let finalStatus: Tables<"refunds">["status"] = "approved";
  if (gatewayRes.status === "processed") {
    const rpcRes = await applyRazorpayRefundProcessedRpc(svc, {
      razorpayPaymentId: ctx.payment.razorpay_payment_id!,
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
    actorId: actor.userId,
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
    paidTotalPaise: ctx.payment.amount_paise,
    refundId: refundRow.id,
    refundAmountPaise: refundRow.amount_paise,
    adminId: actor.userId,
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
