// src/server/domains/payments/wallet-refund.helper.ts
// Voluntary Instant Refund-to-Wallet helper preserving post-payout kitchen clawbacks and auditability.
import "server-only";

import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { evaluateRefundCapacity } from "@/lib/domain/policy.engine";
import { AppError } from "@/lib/errors/app-error";
import { formatInrFromPaise } from "@/lib/utils/money";
import {
  createPendingWalletRefundRow,
  issueInstantWalletRefundRpc,
} from "@/server/data/repositories";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import {
  recordClawbackIfSettled,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-execution.helpers";

import type { RefundDestination } from "@/lib/domain/wallet.types";
import type { Tables } from "@/server/data/database.types";
import type { RefundExecutionContext } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Validates remaining refund capacity for either Original Payment Source or Instant Wallet Credits. */
export function assertRefundExecutionCapacity(input: {
  readonly ctx: RefundExecutionContext;
  readonly existingRow: Tables<"refunds"> | null;
  readonly amountPaise: number;
  readonly destination: RefundDestination;
}): void {
  const { ctx, existingRow, amountPaise, destination } = input;
  const others = ctx.existingRefunds.filter((r) => r.id !== existingRow?.id);
  const maxCombined = Math.max(ctx.payment.amount_paise, ctx.totalOrderOrSubPaise);

  if (destination === "wallet_credits") {
    const cap = evaluateRefundCapacity(
      maxCombined,
      others.map((r) => ({ status: r.status, amountPaise: r.amount_paise })),
      amountPaise
    );
    if (!cap.ok) throw new AppError(cap.error.code, cap.error.message, cap.error.details);
    return;
  }

  const cashCap = evaluateRefundCapacity(
    ctx.payment.amount_paise,
    others
      .filter((r) => (r.refund_destination ?? "original_source") === "original_source")
      .map((r) => ({ status: r.status, amountPaise: r.amount_paise })),
    amountPaise
  );
  if (!cashCap.ok) {
    throw new AppError(cashCap.error.code, cashCap.error.message, cashCap.error.details);
  }
}

/**
 * Settles an order or subscription refund instantaneously into non-expiring customer wallet
 * credits, preserves post-payout kitchen clawback recovery, and emits customer notification.
 */
export async function executeInstantWalletRefundBranch(input: {
  readonly svc: TypedSupabaseClient;
  readonly ctx: RefundExecutionContext;
  readonly existingRow: Tables<"refunds"> | null;
  readonly amountPaise: number;
  readonly adminId: string;
  readonly reasonCode?: string | undefined;
  readonly reasonNote?: string | undefined;
  readonly adminNotes?: string | undefined;
  readonly idempotencyKey?: string | undefined;
}): Promise<RefundOutcomeSummary> {
  const { svc, ctx, existingRow, amountPaise, adminId } = input;
  if (!existingRow && amountPaise <= 0) {
    throw new AppError("VALIDATION_ERROR", "Refund amount must be positive.");
  }

  const refundRow =
    existingRow ??
    (await createPendingWalletRefundRow(svc, {
      targetType: ctx.targetType,
      targetId: ctx.targetId,
      paymentId: ctx.payment.id,
      amountPaise,
      reasonCode: input.reasonCode ?? "other",
      reasonNote: input.reasonNote ?? `Instant ${brandConfig.name} Credits refund`,
      idempotencyKey:
        input.idempotencyKey ?? `wallet-ref-${ctx.targetType}-${ctx.targetId}-${Date.now()}`,
      adminId,
      adminNotes: input.adminNotes,
    }));

  const res = await issueInstantWalletRefundRpc(svc, {
    refundId: refundRow.id,
    actorId: adminId,
  });

  const paidTotalPaise = Math.max(ctx.payment.amount_paise, ctx.totalOrderOrSubPaise);
  const clawbackRecorded = await recordClawbackIfSettled(svc, {
    targetType: ctx.targetType,
    targetId: ctx.targetId,
    referenceLabel: ctx.referenceNumber,
    paidTotalPaise,
    refundId: refundRow.id,
    refundAmountPaise: refundRow.amount_paise,
    adminId,
  });

  if (!Boolean(res.alreadyProcessed)) {
    scheduleAfterTask(async () => {
      await tryDispatchNotification(
        {
          userId: ctx.customerId,
          category: "refund",
          title: `Instant refund credited — ${ctx.referenceNumber}`,
          body: `${formatInrFromPaise(refundRow.amount_paise)} credited to your ${brandConfig.name} Credits wallet (never expires).`,
          actionUrl: routes.customer.wallet,
          dedupeKey: `refund:${refundRow.id}:wallet_processed`,
          metadata: {
            refund_id: refundRow.id,
            amount_paise: refundRow.amount_paise,
            destination: "wallet_credits",
          },
          sendEmail: true,
          emailTemplateKey: "refund_updated",
        },
        { serviceClient: svc }
      );
    });
  }

  return {
    refundId: refundRow.id,
    targetType: ctx.targetType,
    targetId: ctx.targetId,
    rail: "wallet_credits",
    status: "processed",
    providerRefundId: typeof res.walletTransactionId === "string" ? res.walletTransactionId : null,
    providerRefundStatus: "processed",
    amountPaise: refundRow.amount_paise,
    clawbackRecorded,
  };
}
