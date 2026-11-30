// src/lib/subscriptions/prorata-refund.ts
// Deterministic, client-safe pro-rata refund engine for pre-start, mid-plan customer, and kitchen-failure cancellations.

import { GOVERNANCE_POLICY_CONSTANTS } from "@/config/policies";
import { formatInrFromPaise } from "@/lib/utils/money";

export const SUBSCRIPTION_REFUND_MODES = [
  "pre_start",
  "mid_plan_customer",
  "kitchen_failure",
] as const;

export type SubscriptionRefundMode = (typeof SUBSCRIPTION_REFUND_MODES)[number];

export interface ProRataRefundInput {
  readonly mode: SubscriptionRefundMode;
  readonly totalPaidPaise: number;
  readonly totalCredits: number;
  readonly consumedMeals: number;
  readonly remainingMeals: number;
  readonly singleMealRatePaise?: number | undefined;
}

export interface ProRataRefundResult {
  readonly mode: SubscriptionRefundMode;
  readonly totalPaidPaise: number;
  readonly consumedMeals: number;
  readonly remainingMeals: number;
  readonly singleMealRatePaise: number;
  readonly deductionPaise: number;
  readonly refundablePaise: number;
  readonly formulaSummary: string;
}

/** Computes exact integer-paise deduction and refundable UPI total across all 3 cancellation modes. */
export function calculateProRataSubscriptionRefund(input: ProRataRefundInput): ProRataRefundResult {
  const totalPaidPaise = Math.max(0, Math.round(input.totalPaidPaise));
  const totalCredits = Math.max(1, Math.round(input.totalCredits));
  const consumedMeals = Math.min(totalCredits, Math.max(0, Math.round(input.consumedMeals)));
  const remainingMeals = Math.min(totalCredits, Math.max(0, Math.round(input.remainingMeals)));

  const defaultRatePaise = Math.round(totalPaidPaise / totalCredits);
  const singleMealRatePaise =
    input.singleMealRatePaise !== undefined && Number.isFinite(input.singleMealRatePaise)
      ? Math.max(0, Math.round(input.singleMealRatePaise))
      : defaultRatePaise;

  if (input.mode === "pre_start") {
    const rawPercentFee = Math.round(
      totalPaidPaise * (GOVERNANCE_POLICY_CONSTANTS.preStartFeePercent / 100)
    );
    const feeFloor = Math.max(GOVERNANCE_POLICY_CONSTANTS.preStartMinFeePaise, rawPercentFee);
    const deductionPaise = totalPaidPaise === 0 ? 0 : Math.min(totalPaidPaise, feeFloor);
    const refundablePaise = Math.max(0, totalPaidPaise - deductionPaise);

    return {
      mode: input.mode,
      totalPaidPaise,
      consumedMeals,
      remainingMeals,
      singleMealRatePaise,
      deductionPaise,
      refundablePaise,
      formulaSummary: `${formatInrFromPaise(totalPaidPaise)} paid − ${formatInrFromPaise(deductionPaise)} pre-start fee (max ₹25 or 2%) = ${formatInrFromPaise(refundablePaise)}`,
    };
  }

  if (input.mode === "mid_plan_customer") {
    const deductionPaise = Math.min(totalPaidPaise, consumedMeals * singleMealRatePaise);
    const refundablePaise = Math.max(0, totalPaidPaise - deductionPaise);

    return {
      mode: input.mode,
      totalPaidPaise,
      consumedMeals,
      remainingMeals,
      singleMealRatePaise,
      deductionPaise,
      refundablePaise,
      formulaSummary: `${formatInrFromPaise(totalPaidPaise)} paid − (${consumedMeals} consumed × ${formatInrFromPaise(singleMealRatePaise)} single-meal rate) = ${formatInrFromPaise(refundablePaise)}`,
    };
  }

  const refundablePaise = Math.min(
    totalPaidPaise,
    Math.round((remainingMeals / totalCredits) * totalPaidPaise)
  );
  const deductionPaise = totalPaidPaise - refundablePaise;

  return {
    mode: input.mode,
    totalPaidPaise,
    consumedMeals,
    remainingMeals,
    singleMealRatePaise,
    deductionPaise,
    refundablePaise,
    formulaSummary: `(${remainingMeals}/${totalCredits} remaining meals) × ${formatInrFromPaise(totalPaidPaise)} with ₹0 penalty = ${formatInrFromPaise(refundablePaise)}`,
  };
}
