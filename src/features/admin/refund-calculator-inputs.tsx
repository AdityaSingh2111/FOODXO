// src/features/admin/refund-calculator-inputs.tsx
// Subscription selector, manual estimate inputs, cancellation mode radiogroup, and single-meal rate field.
"use client";

import {
  Badge,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import type { AdminCancellableSubscriptionView } from "./admin-ops.types";
import type { SubscriptionRefundMode } from "@/lib/subscriptions/prorata-refund";

const MODE_OPTIONS: ReadonlyArray<{
  readonly value: SubscriptionRefundMode;
  readonly label: string;
  readonly hint: string;
}> = [
  { value: "pre_start", label: "Pre-Start", hint: "Min ₹25 or 2% processing fee" },
  {
    value: "mid_plan_customer",
    label: "Mid-Plan Customer",
    hint: "Consumed meals re-priced at single rate",
  },
  {
    value: "kitchen_failure",
    label: "Kitchen / Platform Failure",
    hint: "100% pro-rata balance · ₹0 penalty",
  },
];

export interface RefundCalculatorInputsProps {
  readonly isManualMode: boolean;
  readonly subscriptions: readonly AdminCancellableSubscriptionView[];
  readonly activeSub: AdminCancellableSubscriptionView | null;
  readonly mode: SubscriptionRefundMode;
  readonly effectiveRateStr: string;
  readonly manualPaidRupees: string;
  readonly manualTotalCredits: string;
  readonly manualConsumedMeals: string;
  readonly onSubscriptionChange: (id: string) => void;
  readonly onModeChange: (mode: SubscriptionRefundMode) => void;
  readonly onSingleRateChange: (val: string) => void;
  readonly onManualPaidChange: (val: string) => void;
  readonly onManualCreditsChange: (val: string) => void;
  readonly onManualConsumedChange: (val: string) => void;
}

/** Form input controls for the Admin Pro-Rata Subscription Refund Calculator. */
export function RefundCalculatorInputs({
  isManualMode,
  subscriptions,
  activeSub,
  mode,
  effectiveRateStr,
  manualPaidRupees,
  manualTotalCredits,
  manualConsumedMeals,
  onSubscriptionChange,
  onModeChange,
  onSingleRateChange,
  onManualPaidChange,
  onManualCreditsChange,
  onManualConsumedChange,
}: RefundCalculatorInputsProps) {
  return (
    <div className="space-y-5">
      {!isManualMode && subscriptions.length > 0 && activeSub ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="admin-sub-selector" className="text-text-primary text-sm font-medium">
              Subscription
            </label>
            <Select value={activeSub.id} onValueChange={onSubscriptionChange}>
              <SelectTrigger id="admin-sub-selector" aria-label="Select subscription">
                <SelectValue placeholder="Choose a customer subscription" />
              </SelectTrigger>
              <SelectContent>
                {subscriptions.map((sub) => (
                  <SelectItem key={sub.id} value={sub.id}>
                    {sub.subscriptionNumber} · {sub.customerName} ({sub.planName})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="neutral">{activeSub.kitchenName}</Badge>
            <Badge variant="info">{activeSub.consumedMeals} delivered / consumed</Badge>
            <Badge variant="accent">
              {activeSub.remainingMeals} of {activeSub.totalCredits} remaining
            </Badge>
            <Badge variant="neutral">Valid until {activeSub.validUntil}</Badge>
          </div>
        </div>
      ) : isManualMode ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="manual-total-paid" className="text-text-primary text-xs font-medium">
              Total Paid (₹)
            </label>
            <Input
              id="manual-total-paid"
              type="number"
              min={0}
              value={manualPaidRupees}
              onChange={(e) => onManualPaidChange(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="manual-total-credits" className="text-text-primary text-xs font-medium">
              Total Credits
            </label>
            <Input
              id="manual-total-credits"
              type="number"
              min={1}
              value={manualTotalCredits}
              onChange={(e) => onManualCreditsChange(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="manual-consumed" className="text-text-primary text-xs font-medium">
              Consumed Meals
            </label>
            <Input
              id="manual-consumed"
              type="number"
              min={0}
              value={manualConsumedMeals}
              onChange={(e) => onManualConsumedChange(e.target.value)}
            />
          </div>
        </div>
      ) : (
        <p className="text-text-secondary text-sm">
          No active or pending subscriptions found. Toggle Manual Estimate to run ad-hoc refund
          math.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-2 md:col-span-2">
          <span id="calc-mode-label" className="text-text-primary block text-sm font-medium">
            Cancellation Mode
          </span>
          <div
            role="radiogroup"
            aria-labelledby="calc-mode-label"
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={mode === opt.value}
                onClick={() => onModeChange(opt.value)}
                className={cn(
                  "focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] cursor-pointer flex-col justify-center rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                  mode === opt.value
                    ? "border-primary bg-primary-subtle text-primary"
                    : "border-border-subtle bg-surface text-text-primary hover:bg-surface-muted"
                )}
              >
                <span className="text-sm font-semibold">{opt.label}</span>
                <span className="text-text-secondary text-[11px] leading-snug">{opt.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="calc-single-rate" className="text-text-primary text-sm font-medium">
            Single-Meal Rate (₹)
          </label>
          <Input
            id="calc-single-rate"
            type="number"
            min={0}
            step="1"
            value={effectiveRateStr}
            onChange={(e) => onSingleRateChange(e.target.value)}
          />
          <p className="text-text-tertiary text-xs">
            Applied to consumed meals under Mid-Plan Customer mode.
          </p>
        </div>
      </div>
    </div>
  );
}
