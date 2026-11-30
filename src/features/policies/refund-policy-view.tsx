// src/features/policies/refund-policy-view.tsx
// Plain-English Refund & Cancellation Policy with live-calculated worked INR pro-rata examples.
import { RotateCcw } from "lucide-react";

import { brandConfig } from "@/config/brand";
import { GOVERNANCE_POLICY_CONSTANTS } from "@/config/policies";
import { calculateProRataSubscriptionRefund } from "@/lib/subscriptions/prorata-refund";
import { formatInrFromPaise } from "@/lib/utils/money";

import { PolicyPageLayout, PolicySectionCard } from "./policy-layout";

/** Plain-English Refund Policy backed by deterministic pro-rata refund math and SLA constants. */
export function RefundPolicyView() {
  const preStartExample = calculateProRataSubscriptionRefund({
    mode: "pre_start",
    totalPaidPaise: 91000,
    totalCredits: 7,
    consumedMeals: 0,
    remainingMeals: 7,
  });

  const midPlanExample = calculateProRataSubscriptionRefund({
    mode: "mid_plan_customer",
    totalPaidPaise: 91000,
    totalCredits: 7,
    consumedMeals: 2,
    remainingMeals: 5,
    singleMealRatePaise: 15000,
  });

  const failureExample = calculateProRataSubscriptionRefund({
    mode: "kitchen_failure",
    totalPaidPaise: 91000,
    totalCredits: 7,
    consumedMeals: 2,
    remainingMeals: 5,
  });

  return (
    <PolicyPageLayout
      activePolicy="refund-policy"
      badgeLabel={`${brandConfig.name} Refund Protection`}
      headingId="refund-policy-heading"
      title="Refund & Cancellation Policy"
      summary="Transparent rules for single-meal pre-orders, upfront tiffin subscription cancellations, kitchen failures, and manual UPI refund timelines."
      icon={<RotateCcw aria-hidden="true" className="size-3.5" />}
    >
      <PolicySectionCard title="1. Tiffin Subscription Cancellations & Pro-Rata Math">
        <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3.5">
          <p className="text-text-primary font-semibold">Pre-Start Cancellation</p>
          <p className="mt-1">
            Cancelled before your first scheduled meal enters preparation: payment gateway and
            verification processing fee of{" "}
            <strong>{GOVERNANCE_POLICY_CONSTANTS.preStartFeeRuleLabel}</strong> is deducted.
          </p>
          <p className="text-text-tertiary mt-1 text-xs">
            Example: {preStartExample.formulaSummary}
          </p>
        </div>

        <div className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border p-3.5">
          <p className="text-text-primary font-semibold">Mid-Plan Customer Cancellation</p>
          <p className="mt-1">
            Delivered meals are re-priced at the kitchen&apos;s standard single-meal rate (since
            subscription bundle discounts apply only to full plans), and the remaining balance is
            refunded cleanly:
          </p>
          <p className="text-text-tertiary mt-1 text-xs">
            Example (2 delivered of 7 meals on ₹910 plan at ₹150 single rate):{" "}
            {midPlanExample.formulaSummary}
          </p>
        </div>

        <div className="border-success/35 bg-success-bg rounded-[var(--radius-md)] border p-3.5">
          <p className="text-success font-semibold">Kitchen or Platform Failure (Zero Penalty)</p>
          <p className="text-text-primary mt-1">
            If a partner kitchen cancels an approved subscription, closes unexpectedly, or{" "}
            {brandConfig.name} fails fulfilment, you receive a <strong>100% pro-rata refund</strong>{" "}
            across all undelivered credits with ₹0 penalty.
          </p>
          <p className="text-text-secondary mt-1 text-xs">
            Example (5 undelivered of 7 meals): {failureExample.formulaSummary}
          </p>
        </div>
      </PolicySectionCard>

      <PolicySectionCard title="2. Single-Meal Pre-Order Cancellations">
        <p>
          Orders not yet confirmed or rejected by a kitchen before its slot cut-off qualify for full
          manual refund review (capped cleanly to verified payment totals).
        </p>
        <p>
          Once an order reaches preparation (`preparing` or `ready_for_pickup`), customer
          cancellations cannot be granted automatically because meals are cooked to order.
        </p>
      </PolicySectionCard>

      <PolicySectionCard title="3. Manual UPI Refund Timeline">
        <p>
          All refunds are reviewed and disbursed manually by verified {brandConfig.name} operations
          administrators (minimum {formatInrFromPaise(0)} to original verified payment ceiling) via
          UPI or bank transfer within{" "}
          <strong>{GOVERNANCE_POLICY_CONSTANTS.upiRefundSlaBusinessDays}</strong> with a recorded
          bank reference ID.
        </p>
      </PolicySectionCard>
    </PolicyPageLayout>
  );
}
