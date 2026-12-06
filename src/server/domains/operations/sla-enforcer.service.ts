// src/server/domains/operations/sla-enforcer.service.ts
// Enforces 10m Chef acceptance escalation alerts and 15m auto-cancellation with automated refund routing.
import "server-only";

import {
  listOverduePlacedOrdersForSlaRepo,
  systemCancelUnacceptedOrderRepo,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  getEffectiveRuntimeConfig,
  getOpsRuntimeFlags,
} from "@/server/domains/operations/operations.service";
import {
  executeOrderSlaEscalation,
  notifySlaAutoCancellation,
  routeSlaTimeoutRefund,
} from "@/server/domains/operations/sla-enforcer.helpers";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface SlaEnforcementSummary {
  readonly scanned: number;
  readonly escalated: number;
  readonly autoCancelled: number;
  readonly razorpayRefundsInitiated: number;
  readonly manualRefundsQueued: number;
  readonly errors: number;
}

/**
 * Scans bounded overdue `placed` orders, firing 10m Chef/Admin escalation alerts and
 * 15m auto-cancellation with Razorpay auto-refund (or priority Manual UPI refund queuing).
 */
export async function enforceChefOrderSlas(options?: {
  readonly now?: Date | undefined;
  readonly batchLimit?: number | undefined;
  readonly serviceClient?: TypedSupabaseClient | undefined;
}): Promise<SlaEnforcementSummary> {
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const now = options?.now ?? new Date();
  const [effectiveConfig, opsFlags] = await Promise.all([
    getEffectiveRuntimeConfig(svc),
    getOpsRuntimeFlags(svc),
  ]);

  const escalationMins = effectiveConfig.chefEscalationMinutes;
  const timeoutMins = Math.max(escalationMins + 1, effectiveConfig.chefAcceptTimeoutMinutes);
  const cutoffIso = new Date(now.getTime() - escalationMins * 60_000).toISOString();
  const candidates = await listOverduePlacedOrdersForSlaRepo(
    svc,
    cutoffIso,
    options?.batchLimit ?? 30
  );

  let escalated = 0;
  let autoCancelled = 0;
  let razorpayRefundsInitiated = 0;
  let manualRefundsQueued = 0;
  let errors = 0;

  for (const order of candidates) {
    try {
      const anchorMs = Date.parse(order.placed_at ?? order.created_at);
      if (!Number.isFinite(anchorMs)) continue;
      const ageMinutes = (now.getTime() - anchorMs) / 60_000;

      if (ageMinutes >= timeoutMins && opsFlags.autoCancelOnChefTimeout) {
        const cancelRes = await systemCancelUnacceptedOrderRepo(
          svc,
          order.id,
          `Kitchen did not accept within ${timeoutMins} minutes`
        );
        if (!cancelRes.cancelled) continue;

        autoCancelled += 1;
        const refundRes = await routeSlaTimeoutRefund(svc, order);
        if (refundRes.railOutcome === "razorpay") razorpayRefundsInitiated += 1;
        if (refundRes.railOutcome === "manual_upi") manualRefundsQueued += 1;

        await notifySlaAutoCancellation({
          svc,
          order,
          railOutcome: refundRes.railOutcome,
          gatewayFailed: refundRes.gatewayFailed,
          timeoutMins,
        });
        continue;
      }

      if (ageMinutes >= escalationMins && !order.chef_sla_escalated_at) {
        const didEscalate = await executeOrderSlaEscalation(svc, order, escalationMins);
        if (didEscalate) escalated += 1;
      }
    } catch {
      errors += 1;
    }
  }

  return {
    scanned: candidates.length,
    escalated,
    autoCancelled,
    razorpayRefundsInitiated,
    manualRefundsQueued,
    errors,
  };
}
