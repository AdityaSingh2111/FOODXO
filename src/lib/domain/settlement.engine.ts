// src/lib/domain/settlement.engine.ts
// Pure integer-paise domain calculators for CGST/SGST tax splits, chef refund clawbacks,
// and deterministic kitchen payout settlement totals.

const BPS_DENOMINATOR = 10_000;

export interface GstSplitBreakdown {
  readonly totalTaxPaise: number;
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly effectiveTaxRatePct: number;
}

export interface SettlementOrderLine {
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly platformFeePaise: number;
}

export interface SettlementSubscriptionLine {
  readonly totalPaise: number;
}

export interface KitchenSettlementInput {
  readonly orders: readonly SettlementOrderLine[];
  readonly subscriptions: readonly SettlementSubscriptionLine[];
  readonly commissionBps: number;
  readonly gatewayFeeSharePaise?: number | undefined;
  readonly pendingClawbackPaise?: number | undefined;
}

export interface KitchenSettlementSummary {
  readonly orderCount: number;
  readonly subscriptionCount: number;
  readonly grossPaise: number;
  readonly commissionPaise: number;
  readonly gatewayFeeSharePaise: number;
  readonly availableBeforeClawbackPaise: number;
  readonly totalPendingClawbackPaise: number;
  readonly appliedClawbackPaise: number;
  readonly remainingCarryForwardClawbackPaise: number;
  readonly netPayablePaise: number;
}

function clampNonNegInt(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

/**
 * Splits total GST tax integer paise evenly into CGST + SGST with exact paise conservation.
 */
export function calculateGstSplit(
  totalTaxPaise: number,
  taxableBasePaise = 0,
  taxBps = 0
): GstSplitBreakdown {
  const cleanTax = clampNonNegInt(totalTaxPaise);
  const cgstPaise = Math.floor(cleanTax / 2);
  const sgstPaise = cleanTax - cgstPaise;
  const effectiveTaxRatePct =
    taxBps > 0
      ? Number((taxBps / 100).toFixed(2))
      : taxableBasePaise > 0 && cleanTax > 0
        ? Number(((cleanTax / taxableBasePaise) * 100).toFixed(2))
        : 0;

  return { totalTaxPaise: cleanTax, cgstPaise, sgstPaise, effectiveTaxRatePct };
}

/**
 * Computes proportional chef-net clawback in integer paise when a previously settled order
 * or tiffin subscription is refunded, capped cleanly at the settled chef payout share.
 */
export function computeKitchenClawbackSharePaise(input: {
  readonly refundAmountPaise: number;
  readonly paidTotalPaise: number;
  readonly settledKitchenNetPaise: number;
}): number {
  const refund = clampNonNegInt(input.refundAmountPaise);
  const paid = clampNonNegInt(input.paidTotalPaise);
  const settled = clampNonNegInt(input.settledKitchenNetPaise);
  if (refund === 0 || paid === 0 || settled === 0) {
    return 0;
  }
  if (refund >= paid) {
    return settled;
  }
  return Math.min(settled, Math.round((refund * settled) / paid));
}

/**
 * Computes deterministic kitchen settlement totals across eligible orders and tiffin subscriptions.
 * Enforces `netPayablePaise = max(0, gross - commission - gatewayShare - appliedClawback)`.
 */
export function calculateKitchenSettlementSummary(
  input: KitchenSettlementInput
): KitchenSettlementSummary {
  const safeCommissionBps = Math.min(BPS_DENOMINATOR, clampNonNegInt(input.commissionBps));
  const gatewayFeeSharePaise = clampNonNegInt(input.gatewayFeeSharePaise ?? 0);
  const totalPendingClawbackPaise = clampNonNegInt(input.pendingClawbackPaise ?? 0);

  let grossPaise = 0;
  let commissionPaise = 0;

  for (const order of input.orders) {
    const orderGross =
      clampNonNegInt(order.subtotalPaise) + clampNonNegInt(order.packagingFeePaise);
    const orderComm = Math.min(
      orderGross,
      clampNonNegInt(order.platformFeePaise) ||
        Math.round((clampNonNegInt(order.subtotalPaise) * safeCommissionBps) / BPS_DENOMINATOR)
    );
    grossPaise += orderGross;
    commissionPaise += orderComm;
  }

  for (const sub of input.subscriptions) {
    const subGross = clampNonNegInt(sub.totalPaise);
    const subComm = Math.min(
      subGross,
      Math.round((subGross * safeCommissionBps) / BPS_DENOMINATOR)
    );
    grossPaise += subGross;
    commissionPaise += subComm;
  }

  const availableBeforeClawbackPaise = Math.max(
    0,
    grossPaise - commissionPaise - gatewayFeeSharePaise
  );
  const appliedClawbackPaise = Math.min(availableBeforeClawbackPaise, totalPendingClawbackPaise);
  const remainingCarryForwardClawbackPaise = Math.max(
    0,
    totalPendingClawbackPaise - appliedClawbackPaise
  );
  const netPayablePaise = Math.max(0, availableBeforeClawbackPaise - appliedClawbackPaise);

  return {
    orderCount: input.orders.length,
    subscriptionCount: input.subscriptions.length,
    grossPaise,
    commissionPaise,
    gatewayFeeSharePaise,
    availableBeforeClawbackPaise,
    totalPendingClawbackPaise,
    appliedClawbackPaise,
    remainingCarryForwardClawbackPaise,
    netPayablePaise,
  };
}
