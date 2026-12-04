// src/features/checkout/checkout-helpers.ts
// Cart quantity, pricing preview, and Razorpay/Manual UPI submission helpers for CheckoutFlow.
import { clearLocalCartBackup } from "@/lib/cart/local-cart-backup";
import { adjustSessionCartItemQuantity, readSessionCartSnapshot } from "@/lib/cart/session-cart";
import { calculateOrderPricing } from "@/lib/domain/pricing.engine";
import {
  initiateRazorpayOrderCheckoutAction,
  placeOrderAction,
} from "@/server/actions/checkout.actions";

import type { CheckoutFlowProps, CheckoutLineItemView } from "@/features/checkout/checkout-types";
import type { OrderPricingBreakdown } from "@/lib/domain/pricing.engine";
import type { AppResult } from "@/lib/errors/app-error";
import type { RazorpayLaunchPayload } from "@/lib/payments/razorpay-script";

export function applyCartItemDelta(
  prev: readonly CheckoutLineItemView[],
  scheduleId: string,
  menuScheduleItemId: string,
  delta: number
): CheckoutLineItemView[] {
  const next = prev.flatMap((item) => {
    if (item.menuScheduleItemId !== menuScheduleItemId) return [item];
    const maxQty = item.maxAllowed ?? Math.max(10, item.quantity);
    const nextQty = Math.min(maxQty, Math.max(0, item.quantity + delta));
    return nextQty > 0 ? [{ ...item, quantity: nextQty }] : [];
  });

  if (readSessionCartSnapshot().scheduleId === scheduleId) {
    adjustSessionCartItemQuantity(menuScheduleItemId, delta);
  }
  return next;
}

export function clearCheckoutCartStorage(scheduleId: string): void {
  try {
    window.sessionStorage.removeItem(`homefood.cart.${scheduleId}`);
  } catch {
    // Ignore restricted storage contexts.
  }
  clearLocalCartBackup();
}

export function computeCheckoutPricingPreview(
  cartItems: readonly CheckoutLineItemView[],
  pricingConfig: CheckoutFlowProps["pricingConfig"],
  commissionBps: number,
  discountPaise = 0
): AppResult<OrderPricingBreakdown> | null {
  if (cartItems.length === 0) return null;
  return calculateOrderPricing({
    items: cartItems.map((item) => ({
      unitPricePaise: item.unitPricePaise,
      packagingFeePaise: item.packagingFeePaise,
      quantity: item.quantity,
    })),
    deliveryFeePaise: pricingConfig.deliveryFeePaise,
    freeDeliveryThresholdPaise: pricingConfig.freeDeliveryThresholdPaise,
    commissionBps,
    discountPaise,
    foodTaxBps: pricingConfig.foodTaxBps,
    deliveryTaxBps: pricingConfig.deliveryTaxBps,
  });
}

function buildPayloadOrError(input: {
  readonly cartItems: readonly CheckoutLineItemView[];
  readonly selectedAddressId: string;
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly idempotencyKey: string;
  readonly promoCode?: string | undefined;
  readonly useWalletCredits?: boolean | undefined;
}) {
  if (input.cartItems.length === 0) {
    return { error: "Add at least one dish before placing your order.", payload: null };
  }
  if (!input.selectedAddressId) {
    return {
      error: "Select or add a delivery address before placing your order.",
      payload: null,
    };
  }
  return {
    error: null,
    payload: {
      addressId: input.selectedAddressId,
      kitchenId: input.kitchenId,
      scheduleId: input.scheduleId,
      items: input.cartItems.map((item) => ({
        menuScheduleItemId: item.menuScheduleItemId,
        quantity: item.quantity,
      })),
      idempotencyKey: input.idempotencyKey,
      ...(input.promoCode ? { promoCode: input.promoCode } : {}),
      ...(input.useWalletCredits ? { useWalletCredits: true } : {}),
    },
  };
}

export async function runRazorpayOrderRequest(input: {
  readonly cartItems: readonly CheckoutLineItemView[];
  readonly selectedAddressId: string;
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly idempotencyKey: string;
  readonly promoCode?: string | undefined;
  readonly useWalletCredits?: boolean | undefined;
}): Promise<AppResult<RazorpayLaunchPayload>> {
  const built = buildPayloadOrError(input);
  if (!built.payload) {
    return {
      ok: false,
      error: { code: "VALIDATION_ERROR", message: built.error },
    };
  }
  return initiateRazorpayOrderCheckoutAction(built.payload);
}

export async function runManualUpiOrderRequest(input: {
  readonly cartItems: readonly CheckoutLineItemView[];
  readonly selectedAddressId: string;
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly idempotencyKey: string;
  readonly promoCode?: string | undefined;
  readonly useWalletCredits?: boolean | undefined;
}): Promise<
  | { readonly ok: true; readonly orderId: string; readonly orderPlacedImmediately: boolean }
  | { readonly ok: false; readonly message: string }
> {
  const built = buildPayloadOrError(input);
  if (!built.payload) {
    return { ok: false, message: built.error };
  }
  try {
    const result = await placeOrderAction(built.payload);
    if (!result.ok) {
      return { ok: false, message: result.error.message };
    }
    clearCheckoutCartStorage(input.scheduleId);
    return {
      ok: true,
      orderId: result.data.order_id,
      orderPlacedImmediately: Boolean(result.data.orderPlacedImmediately),
    };
  } catch {
    return { ok: false, message: "Unable to place order right now. Please try again." };
  }
}
