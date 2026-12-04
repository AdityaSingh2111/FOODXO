// src/lib/domain/pricing.engine.ts
// Pure isomorphic integer-paise order pricing calculator.
// Computes customer grand total, delivery fee waivers, commission, parameterized taxes, and kitchen net.
import { err, ok } from "@/lib/errors/app-error";

import type { WalletCheckoutSplit } from "@/lib/domain/wallet.types";
import type { AppResult } from "@/lib/errors/app-error";

const BPS_DENOMINATOR = 10_000;

export interface PricingLineItem {
  /** Authoritative menu unit price in integer paise (must be > 0). */
  readonly unitPricePaise: number;
  /** Optional per-unit packaging fee in integer paise (defaults to 0). */
  readonly packagingFeePaise?: number | undefined;
  /** Positive integer quantity. */
  readonly quantity: number;
}

export interface OrderPricingInput {
  readonly items: readonly PricingLineItem[];
  readonly deliveryFeePaise: number;
  readonly freeDeliveryThresholdPaise: number;
  readonly discountPaise?: number | undefined;
  readonly commissionBps: number;
  readonly foodTaxBps: number;
  readonly deliveryTaxBps: number;
}

export interface OrderPricingBreakdown {
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly deliveryFeePaise: number;
  readonly discountPaise: number;
  readonly foodTaxPaise: number;
  readonly deliveryTaxPaise: number;
  readonly grandTotalPaise: number;
  readonly platformFeePaise: number;
  readonly kitchenNetPaise: number;
}

function isNonNegativeSafeInt(value: number): boolean {
  return (
    Number.isFinite(value) && Number.isInteger(value) && Number.isSafeInteger(value) && value >= 0
  );
}

function isValidBps(value: number): boolean {
  return isNonNegativeSafeInt(value) && value <= BPS_DENOMINATOR;
}

function applyBps(amountPaise: number, bps: number): number {
  // Integer division with half-up/nearest rounding avoids accumulating float precision error.
  return Math.round((amountPaise * bps) / BPS_DENOMINATOR);
}

/**
 * Calculates an exact integer-paise breakdown for an order.
 * Tax rates (`foodTaxBps`, `deliveryTaxBps`) remain parameterized pending CA sign-off.
 */
export function calculateOrderPricing(input: OrderPricingInput): AppResult<OrderPricingBreakdown> {
  if (input.items.length === 0) {
    return err("VALIDATION_ERROR", "Order must include at least one line item.");
  }

  if (
    !isNonNegativeSafeInt(input.deliveryFeePaise) ||
    !isNonNegativeSafeInt(input.freeDeliveryThresholdPaise)
  ) {
    return err(
      "VALIDATION_ERROR",
      "Delivery fees and thresholds must be non-negative integer paise."
    );
  }

  const rawDiscountPaise = input.discountPaise ?? 0;
  if (!isNonNegativeSafeInt(rawDiscountPaise)) {
    return err("VALIDATION_ERROR", "Discount must be a non-negative integer in paise.");
  }

  if (
    !isValidBps(input.commissionBps) ||
    !isValidBps(input.foodTaxBps) ||
    !isValidBps(input.deliveryTaxBps)
  ) {
    return err("VALIDATION_ERROR", "Basis points rates must be integers between 0 and 10000.");
  }

  let subtotalPaise = 0;
  let packagingFeePaise = 0;

  for (const item of input.items) {
    if (!isNonNegativeSafeInt(item.quantity) || item.quantity <= 0) {
      return err("VALIDATION_ERROR", "Item quantity must be a positive integer.");
    }
    if (!isNonNegativeSafeInt(item.unitPricePaise) || item.unitPricePaise <= 0) {
      return err("VALIDATION_ERROR", "Item unit price must be a positive integer in paise.");
    }
    const itemPackaging = item.packagingFeePaise ?? 0;
    if (!isNonNegativeSafeInt(itemPackaging)) {
      return err("VALIDATION_ERROR", "Item packaging fee must be a non-negative integer in paise.");
    }

    subtotalPaise += item.unitPricePaise * item.quantity;
    packagingFeePaise += itemPackaging * item.quantity;
  }

  if (!Number.isSafeInteger(subtotalPaise) || !Number.isSafeInteger(packagingFeePaise)) {
    return err("VALIDATION_ERROR", "Order subtotal exceeds safe integer bounds.");
  }

  const deliveryFeePaise =
    input.freeDeliveryThresholdPaise > 0 && subtotalPaise >= input.freeDeliveryThresholdPaise
      ? 0
      : input.deliveryFeePaise;

  // Cap discount at food subtotal so grand total and taxable food base never become negative.
  const discountPaise = Math.min(rawDiscountPaise, subtotalPaise);
  const taxableFoodBasePaise = subtotalPaise - discountPaise;

  const foodTaxPaise = applyBps(taxableFoodBasePaise, input.foodTaxBps);
  const deliveryTaxPaise = applyBps(deliveryFeePaise, input.deliveryTaxBps);
  const platformFeePaise = applyBps(subtotalPaise, input.commissionBps);
  const kitchenNetPaise = subtotalPaise - platformFeePaise;

  const grandTotalPaise =
    subtotalPaise +
    packagingFeePaise +
    deliveryFeePaise -
    discountPaise +
    foodTaxPaise +
    deliveryTaxPaise;

  return ok({
    subtotalPaise,
    packagingFeePaise,
    deliveryFeePaise,
    discountPaise,
    foodTaxPaise,
    deliveryTaxPaise,
    grandTotalPaise,
    platformFeePaise,
    kitchenNetPaise,
  });
}

/**
 * Pure FIFO checkout tender split: consumes expiring promo credits first, then non-expiring
 * refund credits, leaving `netPayablePaise` for UPI / Razorpay without altering GST totals.
 */
export function calculateWalletCheckoutSplit(input: {
  readonly grandTotalPaise: number;
  readonly promoBalancePaise: number;
  readonly refundBalancePaise: number;
  readonly useCredits: boolean;
}): WalletCheckoutSplit {
  const safeGrandTotal = Math.max(0, Math.trunc(input.grandTotalPaise));
  if (!input.useCredits || safeGrandTotal <= 0) {
    return {
      walletAppliedPaise: 0,
      walletPromoAppliedPaise: 0,
      walletRefundAppliedPaise: 0,
      netPayablePaise: safeGrandTotal,
      coversFullOrder: false,
    };
  }

  const safePromo = Math.max(0, Math.trunc(input.promoBalancePaise));
  const safeRefund = Math.max(0, Math.trunc(input.refundBalancePaise));
  const walletPromoAppliedPaise = Math.min(safeGrandTotal, safePromo);
  const remainingNeed = safeGrandTotal - walletPromoAppliedPaise;
  const walletRefundAppliedPaise = Math.min(remainingNeed, safeRefund);
  const walletAppliedPaise = walletPromoAppliedPaise + walletRefundAppliedPaise;
  const netPayablePaise = Math.max(0, safeGrandTotal - walletAppliedPaise);

  return {
    walletAppliedPaise,
    walletPromoAppliedPaise,
    walletRefundAppliedPaise,
    netPayablePaise,
    coversFullOrder: walletAppliedPaise > 0 && netPayablePaise === 0,
  };
}
