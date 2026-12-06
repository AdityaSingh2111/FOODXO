// src/server/domains/payments/razorpay-refund.service.ts
// AAL2-gated unified refund execution service routing Wallet Credits, Manual UPI, and Razorpay API.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { adminExecuteRefundSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { getRefundTargetContext, listUnifiedAdminRefundQueue } from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { executeRazorpayGatewayBranch } from "@/server/domains/payments/razorpay-refund-gateway.helper";
import { assertRefundExecutionCapacity } from "@/server/domains/payments/refund-capacity.helper";
import {
  ensureApprovedGatewayRefundRow,
  executeManualUpiRefundBranch,
  type RefundOutcomeSummary,
} from "@/server/domains/payments/refund-execution.helpers";
import { executeInstantWalletRefundBranch } from "@/server/domains/payments/wallet-refund.helper";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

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
 * Executes an `aal2` admin refund with rate limiting, net cumulative cap enforcement,
 * atomic gateway claim/settlement, or Manual UPI / Wallet Credit settlement.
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

  return executeRazorpayGatewayBranch({
    svc,
    ctx,
    refundRow,
    adminId: actor.userId,
  });
}
