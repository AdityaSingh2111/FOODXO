// src/features/checkout/checkout-summary-card.tsx
// Focused transparent checkout pricing breakdown card powered by MoneyDisplay.
"use client";

import { MoneyDisplay } from "@/components/patterns";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { CheckoutMethodSelector } from "@/features/checkout/checkout-method-selector";
import { CheckoutWalletToggle } from "@/features/checkout/checkout-wallet-toggle";
import { RazorpayCheckoutButton } from "@/features/checkout/razorpay-checkout-button";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { calculateWalletCheckoutSplit } from "@/lib/domain/pricing.engine";
import { formatInrFromPaise } from "@/lib/utils/money";
import { useIsBelowLgViewport } from "@/lib/utils/viewport";

import type { SelectedCheckoutRail } from "@/features/checkout/checkout-method-selector";
import type { OrderPricingBreakdown } from "@/lib/domain/pricing.engine";
import type { WalletBalanceSummary } from "@/lib/domain/wallet.types";
import type { AppResult } from "@/lib/errors/app-error";
import type { RazorpayLaunchPayload } from "@/lib/payments/razorpay-script";

export interface CheckoutSummaryCardProps {
  readonly breakdown: OrderPricingBreakdown;
  readonly minOrderPaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly canSubmit: boolean;
  readonly isSubmitting: boolean;
  readonly onSubmit: () => void;
  readonly razorpayAvailable?: boolean | undefined;
  readonly manualUpiAvailable?: boolean | undefined;
  readonly selectedRail?: SelectedCheckoutRail | undefined;
  readonly onSelectRail?: ((rail: SelectedCheckoutRail) => void) | undefined;
  readonly onRazorpayOrder?: (() => Promise<AppResult<RazorpayLaunchPayload>>) | undefined;
  readonly onClearCart?: (() => void) | undefined;
  readonly onGatewayError?: ((msg: string) => void) | undefined;
  readonly walletBalance?: WalletBalanceSummary | null | undefined;
  readonly useWalletCredits?: boolean | undefined;
  readonly onToggleWalletCredits?: ((checked: boolean) => void) | undefined;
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
  razorpayAvailable = false,
  manualUpiAvailable = true,
  selectedRail = "manual_upi",
  onSelectRail,
  onRazorpayOrder,
  onClearCart,
  onGatewayError,
  walletBalance,
  useWalletCredits = false,
  onToggleWalletCredits,
}: CheckoutSummaryCardProps) {
  const isBelowLg = useIsBelowLgViewport();
  const totalTaxPaise = breakdown.foodTaxPaise + breakdown.deliveryTaxPaise;
  const belowMinOrder = breakdown.subtotalPaise < minOrderPaise;
  const walletSplit = calculateWalletCheckoutSplit({
    grandTotalPaise: breakdown.grandTotalPaise,
    promoBalancePaise: walletBalance?.promoBalancePaise ?? 0,
    refundBalancePaise: walletBalance?.refundBalancePaise ?? 0,
    useCredits: Boolean(useWalletCredits && walletBalance?.walletEnabled),
  });
  const usingRazorpay =
    !walletSplit.coversFullOrder &&
    selectedRail === "razorpay" &&
    razorpayAvailable &&
    Boolean(onRazorpayOrder);
  const payablePaise = walletSplit.netPayablePaise;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Price breakdown</CardTitle>
          <CardDescription>
            {usingRazorpay
              ? "Instant UPI Intent & Card confirmation via Razorpay."
              : "Pay securely via UPI · Confirmed shortly after transfer."}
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
          {breakdown.discountPaise > 0 ? (
            <div className="text-success flex items-center justify-between font-medium">
              <span>Promo savings</span>
              <span>-{formatInrFromPaise(breakdown.discountPaise)}</span>
            </div>
          ) : null}

          <div className="border-border-subtle flex items-center justify-between border-t pt-3">
            <span className="text-text-primary font-semibold">Grand total</span>
            <MoneyDisplay amountPaise={breakdown.grandTotalPaise} size="lg" />
          </div>

          {onToggleWalletCredits ? (
            <CheckoutWalletToggle
              walletBalance={walletBalance}
              checked={useWalletCredits}
              appliedPaise={walletSplit.walletAppliedPaise}
              disabled={isSubmitting}
              onToggle={onToggleWalletCredits}
            />
          ) : null}

          {walletSplit.walletAppliedPaise > 0 ? (
            <div className="border-border-subtle bg-success-bg/35 space-y-1 rounded-[var(--radius-sm)] border px-3 py-2 text-xs tabular-nums">
              <div className="text-success flex items-center justify-between font-medium">
                <span>{brandConfig.name} Credits applied</span>
                <span>−{formatInrFromPaise(walletSplit.walletAppliedPaise)}</span>
              </div>
              <div className="text-text-primary flex items-center justify-between text-sm font-bold">
                <span>Net payable</span>
                <MoneyDisplay amountPaise={payablePaise} size="md" />
              </div>
            </div>
          ) : null}

          {belowMinOrder ? (
            <p role="alert" className="text-warning text-xs font-medium">
              Minimum food subtotal is {formatInrFromPaise(minOrderPaise)}.
            </p>
          ) : null}

          {!walletSplit.coversFullOrder &&
          razorpayAvailable &&
          manualUpiAvailable &&
          onSelectRail ? (
            <CheckoutMethodSelector
              value={selectedRail}
              onChange={onSelectRail}
              disabled={isSubmitting}
            />
          ) : null}

          {!isBelowLg ? (
            usingRazorpay && onRazorpayOrder ? (
              <RazorpayCheckoutButton
                amountPaise={payablePaise}
                onCreateGatewayOrder={onRazorpayOrder}
                disabled={!canSubmit || belowMinOrder}
                redirectOnDismiss
                onBeforeModalOpen={() => onClearCart?.()}
                onError={onGatewayError}
              />
            ) : (
              <Button
                type="button"
                size="lg"
                isLoading={isSubmitting}
                loadingText={
                  walletSplit.coversFullOrder ? "Confirming order..." : "Reserving order..."
                }
                disabled={!canSubmit || belowMinOrder}
                onClick={onSubmit}
                className="hidden min-h-[48px] w-full lg:inline-flex"
              >
                {walletSplit.coversFullOrder
                  ? "Place Order Using Credits"
                  : "Proceed to UPI payment"}
              </Button>
            )
          ) : null}

          <PolicyConsentLinks prefixText="Order cut-offs & refunds follow our" />
        </CardContent>
      </Card>

      {isBelowLg ? (
        <div
          role="region"
          aria-label="Checkout payment bar"
          className="border-border-subtle bg-surface/95 fixed inset-x-0 bottom-0 z-[var(--z-sticky)] flex items-center justify-between gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-floating)] backdrop-blur-md lg:hidden"
        >
          <div className="min-w-0">
            <MoneyDisplay amountPaise={payablePaise} size="lg" />
            <p className="text-text-secondary truncate text-[11px]">
              {belowMinOrder
                ? `Add ${formatInrFromPaise(minOrderPaise - breakdown.subtotalPaise)} more to order`
                : walletSplit.coversFullOrder
                  ? `Covered by ${brandConfig.name} Credits`
                  : usingRazorpay
                    ? "Instant UPI / Card"
                    : "Total incl. delivery"}
            </p>
          </div>
          {usingRazorpay && onRazorpayOrder ? (
            <div className="w-[56%] max-w-[230px] shrink-0">
              <RazorpayCheckoutButton
                amountPaise={payablePaise}
                onCreateGatewayOrder={onRazorpayOrder}
                disabled={!canSubmit || belowMinOrder}
                redirectOnDismiss
                onBeforeModalOpen={() => onClearCart?.()}
                onError={onGatewayError}
              />
            </div>
          ) : (
            <Button
              type="button"
              size="lg"
              isLoading={isSubmitting}
              loadingText="Placing order..."
              disabled={!canSubmit || belowMinOrder}
              onClick={onSubmit}
              className="min-h-[48px] shrink-0"
            >
              {walletSplit.coversFullOrder ? "Place Order Using Credits" : "Place Order & Pay"}
            </Button>
          )}
        </div>
      ) : null}
    </>
  );
}
