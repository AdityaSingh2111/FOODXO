// src/server/domains/payments/refund-capacity.helper.ts
// Shared net-ceiling refund capacity evaluators and settled-payout clawback helpers.
import "server-only";

import { routes } from "@/config/routes";
import { evaluateRefundCapacity } from "@/lib/domain/policy.engine";
import { computeKitchenClawbackSharePaise } from "@/lib/domain/settlement.engine";
import { AppError } from "@/lib/errors/app-error";
import { formatInrFromPaise } from "@/lib/utils/money";
import { getSettledPayoutLink, tryAttachOpenBatchClawback } from "@/server/data/repositories";
import { dispatchToActiveAdmins } from "@/server/domains/notifications/notification-bus.service";

import type { RefundDestination } from "@/lib/domain/wallet.types";
import type { Tables } from "@/server/data/database.types";
import type { RefundExecutionContext } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface RefundOutcomeSummary {
  readonly refundId: string;
  readonly targetType: "order" | "subscription";
  readonly targetId: string;
  readonly rail: "razorpay" | "manual_upi" | "wallet_credits";
  readonly status: Tables<"refunds">["status"];
  readonly providerRefundId: string | null;
  readonly providerRefundStatus: string | null;
  readonly amountPaise: number;
  readonly clawbackRecorded: boolean;
}

/** Computes remaining net combined refundable ceiling excluding any already-reversed wallet credits. */
export function computeNetCombinedRefundCeilingPaise(input: {
  readonly paymentAmountPaise: number;
  readonly totalOrderOrSubPaise: number;
  readonly walletReversedPaise?: number | undefined;
}): number {
  const grossCombined = Math.max(input.paymentAmountPaise, input.totalOrderOrSubPaise);
  return Math.max(0, grossCombined - Math.max(0, input.walletReversedPaise ?? 0));
}

/** Resolves full order/subscription paid denominator (`cash + wallet`) for kitchen clawback math. */
export function resolvePaidTotalForClawback(ctx: {
  readonly totalOrderOrSubPaise: number;
  readonly payment: { readonly amount_paise: number };
}): number {
  return Math.max(ctx.payment.amount_paise, ctx.totalOrderOrSubPaise);
}

/** Validates remaining refund capacity for either Original Payment Source or Instant Wallet Credits. */
export function assertRefundExecutionCapacity(input: {
  readonly ctx: RefundExecutionContext;
  readonly existingRow: Tables<"refunds"> | null;
  readonly amountPaise: number;
  readonly destination: RefundDestination;
}): void {
  const { ctx, existingRow, amountPaise, destination } = input;
  const others = ctx.existingRefunds.filter((r) => r.id !== existingRow?.id);
  const netCombinedCeiling = computeNetCombinedRefundCeilingPaise({
    paymentAmountPaise: ctx.payment.amount_paise,
    totalOrderOrSubPaise: ctx.totalOrderOrSubPaise,
    walletReversedPaise: ctx.walletReversedPaise,
  });

  const combinedCap = evaluateRefundCapacity(
    netCombinedCeiling,
    others.map((r) => ({ status: r.status, amountPaise: r.amount_paise })),
    amountPaise
  );
  if (!combinedCap.ok) {
    throw new AppError(
      combinedCap.error.code,
      combinedCap.error.message,
      combinedCap.error.details
    );
  }

  if (destination === "wallet_credits") return;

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

/** Records a proportional post-payout refund clawback adjustment when an order/subscription was settled. */
export async function recordClawbackIfSettled(
  svc: TypedSupabaseClient,
  input: {
    readonly targetType: "order" | "subscription";
    readonly targetId: string;
    readonly referenceLabel: string;
    readonly paidTotalPaise: number;
    readonly refundId: string;
    readonly refundAmountPaise: number;
    readonly adminId: string;
  }
): Promise<boolean> {
  const settled = await getSettledPayoutLink(svc, {
    targetType: input.targetType,
    targetId: input.targetId,
  });
  if (!settled) return false;

  const clawbackPaise = computeKitchenClawbackSharePaise({
    refundAmountPaise: input.refundAmountPaise,
    paidTotalPaise: input.paidTotalPaise,
    settledKitchenNetPaise: settled.settledKitchenNetPaise,
  });
  if (clawbackPaise <= 0) return false;

  const attached = await tryAttachOpenBatchClawback(svc, {
    kitchenId: settled.kitchenId,
    adminId: input.adminId,
    refundId: input.refundId,
    referenceLabel: input.referenceLabel,
    clawbackPaise,
  });

  if (attached) {
    await dispatchToActiveAdmins(
      {
        category: "refund",
        severity: "action_required",
        title: `Post-payout clawback recorded — ${input.referenceLabel}`,
        body: `${formatInrFromPaise(clawbackPaise)} clawback attached after settlement for ${input.referenceLabel}. Verify upcoming payout adjustment.`,
        actionUrl: routes.admin.payouts,
        dedupeKey: `clawback:admin:${input.refundId}`,
        metadata: {
          refund_id: input.refundId,
          kitchen_id: settled.kitchenId,
          clawback_paise: clawbackPaise,
        },
      },
      { serviceClient: svc }
    );
  }

  return attached;
}
