// src/features/checkout/checkout-summary-card.tsx
// Focused transparent checkout pricing breakdown card powered by MoneyDisplay.
"use client";

import { MoneyDisplay } from "@/components/patterns";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { OrderPricingBreakdown } from "@/lib/domain/pricing.engine";

export interface CheckoutSummaryCardProps {
  readonly breakdown: OrderPricingBreakdown;
  readonly minOrderPaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly canSubmit: boolean;
  readonly isSubmitting: boolean;
  readonly onSubmit: () => void;
}

/**
 * Renders server-formula price lines (showing taxes only when > 0) and the submit button.
 */
export function CheckoutSummaryCard({
  breakdown,
  minOrderPaise,
  freeDeliveryThresholdPaise,
  canSubmit,
  isSubmitting,
  onSubmit,
}: CheckoutSummaryCardProps) {
  const totalTaxPaise = breakdown.foodTaxPaise + breakdown.deliveryTaxPaise;
  const belowMinOrder = breakdown.subtotalPaise < minOrderPaise;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Price breakdown</CardTitle>
        <CardDescription>
          Manual UPI payment verified by admin before kitchen confirmation.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Food subtotal</span>
          <MoneyDisplay amountPaise={breakdown.subtotalPaise} size="sm" />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Packaging charges</span>
          <MoneyDisplay amountPaise={breakdown.packagingFeePaise} size="sm" />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">Delivery fee</span>
          <MoneyDisplay amountPaise={breakdown.deliveryFeePaise} size="sm" />
        </div>
        {freeDeliveryThresholdPaise > 0 ? (
          <p className="text-text-tertiary text-xs">
            Free delivery on food orders of {formatInrFromPaise(freeDeliveryThresholdPaise)} or
            above.
          </p>
        ) : null}
        {totalTaxPaise > 0 ? (
          <div className="flex items-center justify-between">
            <span className="text-text-secondary">Taxes</span>
            <MoneyDisplay amountPaise={totalTaxPaise} size="sm" />
          </div>
        ) : null}

        <div className="border-border-subtle flex items-center justify-between border-t pt-3">
          <span className="text-text-primary font-semibold">Grand total</span>
          <MoneyDisplay amountPaise={breakdown.grandTotalPaise} size="lg" />
        </div>

        {belowMinOrder ? (
          <p role="alert" className="text-warning text-xs font-medium">
            Minimum food subtotal is {formatInrFromPaise(minOrderPaise)}.
          </p>
        ) : null}

        <Button
          type="button"
          size="lg"
          isLoading={isSubmitting}
          disabled={!canSubmit || belowMinOrder}
          onClick={onSubmit}
          className="w-full"
        >
          {isSubmitting ? "Reserving order..." : "Proceed to UPI payment"}
        </Button>

        <PolicyConsentLinks prefixText="Order cut-offs & refunds follow our" />
      </CardContent>
    </Card>
  );
}
