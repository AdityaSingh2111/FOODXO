// src/server/domains/payments/refund-execution.helpers.ts
// Focused helper routines for Manual UPI refund branching, gateway row approval, and clawbacks.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  createAndApproveRefundRow,
  getRefundTargetContext,
  manageManualRefund,
} from "@/server/data/repositories";
import { notifyRefundTransition } from "@/server/domains/payments/payment-notifications";
import {
  recordClawbackIfSettled,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-capacity.helper";

import type { Tables } from "@/server/data/database.types";
import type { RefundExecutionContext } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export {
  recordClawbackIfSettled,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-capacity.helper";

function buildOutcome(
  targetType: "order" | "subscription",
  targetId: string,
  refundId: string,
  status: Tables<"refunds">["status"],
  amountPaise: number,
  clawbackRecorded: boolean
): RefundOutcomeSummary {
  return {
    refundId,
    targetType,
    targetId,
    rail: "manual_upi",
    status,
    providerRefundId: null,
    providerRefundStatus: null,
    amountPaise,
    clawbackRecorded,
  };
}

/** Executes Manual UPI refund transitions for single orders or subscriptions without external API calls. */
export async function executeManualUpiRefundBranch(input: {
  readonly db: TypedSupabaseClient;
  readonly svc: TypedSupabaseClient;
  readonly ctx: RefundExecutionContext;
  readonly existingRow: Tables<"refunds"> | null;
  readonly amountPaise: number;
  readonly adminId: string;
  readonly reasonCode?: string | undefined;
  readonly reasonNote?: string | undefined;
  readonly externalRefundReference?: string | undefined;
  readonly adminNotes?: string | undefined;
  readonly idempotencyKey?: string | undefined;
}): Promise<RefundOutcomeSummary> {
  const { db, svc, ctx, existingRow, amountPaise } = input;
  if (ctx.targetType === "subscription") {
    const subRow =
      existingRow ??
      (await createAndApproveRefundRow(svc, {
        targetType: "subscription",
        targetId: ctx.targetId,
        paymentId: ctx.payment.id,
        amountPaise,
        reasonCode: input.reasonCode ?? "customer_cancelled",
        reasonNote: input.reasonNote ?? "Subscription pro-rata Manual UPI refund",
        idempotencyKey: input.idempotencyKey ?? `admin-sub-man-${ctx.targetId}`,
        adminId: input.adminId,
        adminNotes: input.adminNotes,
      }));
    return buildOutcome(
      "subscription",
      ctx.targetId,
      subRow.id,
      subRow.status,
      subRow.amount_paise,
      false
    );
  }

  let refundId = existingRow?.id;
  let status = existingRow?.status;
  if (!refundId) {
    const req = await manageManualRefund(db, {
      action: "request",
      orderId: ctx.targetId,
      amountPaise,
      reasonCode: input.reasonCode ?? "other",
      reasonNote: input.reasonNote ?? "Admin manual refund initiated",
      idempotencyKey: input.idempotencyKey ?? `admin-man-${ctx.targetId}-${amountPaise}`,
    });
    refundId = req.refund_id;
    status = "requested";
  }

  if (status === "requested") {
    const approved = await manageManualRefund(db, {
      action: "approve",
      refundId,
      adminNotes: input.adminNotes ?? "Approved by admin",
    });
    if (!input.externalRefundReference) {
      await notifyRefundTransition({
        action: "approved",
        result: approved,
        customerId: ctx.customerId,
        orderNumber: ctx.referenceNumber,
      });
    }
  }

  if (!input.externalRefundReference) {
    return buildOutcome("order", ctx.targetId, refundId, "approved", amountPaise, false);
  }

  const processed = await manageManualRefund(db, {
    action: "process",
    refundId,
    externalRefundReference: input.externalRefundReference,
    adminNotes: input.adminNotes ?? "Manual UPI refund disbursed",
  });
  await notifyRefundTransition({ action: "processed", result: processed });
  const clawbackRecorded = await recordClawbackIfSettled(svc, {
    targetType: "order",
    targetId: ctx.targetId,
    referenceLabel: ctx.referenceNumber,
    paidTotalPaise: Math.max(ctx.payment.amount_paise, ctx.totalOrderOrSubPaise),
    refundId,
    refundAmountPaise: amountPaise,
    adminId: input.adminId,
  });

  return buildOutcome("order", ctx.targetId, refundId, "processed", amountPaise, clawbackRecorded);
}

/** Ensures a `public.refunds` row exists and is in `approved` state before calling Razorpay API. */
export async function ensureApprovedGatewayRefundRow(input: {
  readonly db: TypedSupabaseClient;
  readonly svc: TypedSupabaseClient;
  readonly ctx: RefundExecutionContext;
  readonly existingRow: Tables<"refunds"> | null;
  readonly amountPaise: number;
  readonly adminId: string;
  readonly reasonCode?: string | undefined;
  readonly reasonNote?: string | undefined;
  readonly adminNotes?: string | undefined;
  readonly idempotencyKey?: string | undefined;
}): Promise<Tables<"refunds">> {
  const { db, svc, ctx, existingRow, amountPaise } = input;
  if (!existingRow) {
    if (ctx.targetType === "order") {
      const req = await manageManualRefund(db, {
        action: "request",
        orderId: ctx.targetId,
        amountPaise,
        reasonCode: input.reasonCode ?? "other",
        reasonNote: input.reasonNote ?? "Admin Razorpay refund initiated",
        idempotencyKey: input.idempotencyKey ?? `rzp-ord-${ctx.targetId}-${Date.now()}`,
      });
      await manageManualRefund(db, {
        action: "approve",
        refundId: req.refund_id,
        adminNotes: input.adminNotes ?? "Approved for automated Razorpay refund",
      });
      const refreshed = await getRefundTargetContext(svc, {
        targetType: "order",
        targetId: ctx.targetId,
      });
      const found = refreshed?.existingRefunds.find((r) => r.id === req.refund_id);
      if (!found) throw new AppError("NOT_FOUND", "Refund record missing after approval.");
      return found;
    }

    return createAndApproveRefundRow(svc, {
      targetType: "subscription",
      targetId: ctx.targetId,
      paymentId: ctx.payment.id,
      amountPaise,
      reasonCode: input.reasonCode ?? "customer_cancelled",
      reasonNote: input.reasonNote ?? "Subscription pro-rata cancellation refund",
      idempotencyKey: input.idempotencyKey ?? `rzp-sub-${ctx.targetId}-${Date.now()}`,
      adminId: input.adminId,
      adminNotes: input.adminNotes ?? "Approved for automated Razorpay refund",
    });
  }

  if (existingRow.status === "requested") {
    if (ctx.targetType === "order") {
      await manageManualRefund(db, {
        action: "approve",
        refundId: existingRow.id,
        adminNotes: input.adminNotes ?? "Approved for Razorpay gateway execution",
      });
      return { ...existingRow, status: "approved", approved_by: input.adminId };
    }
    return createAndApproveRefundRow(svc, {
      targetType: "subscription",
      targetId: ctx.targetId,
      paymentId: ctx.payment.id,
      amountPaise: existingRow.amount_paise,
      reasonCode: existingRow.reason_code,
      reasonNote: existingRow.reason_note,
      idempotencyKey: existingRow.idempotency_key,
      adminId: input.adminId,
      adminNotes: input.adminNotes,
    });
  }

  return existingRow;
}
