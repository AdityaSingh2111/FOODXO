// src/features/checkout/use-checkout-submit.ts
// Client hook encapsulating idempotent Razorpay & Manual/Wallet order submission state cleanly.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { toast } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import {
  clearCheckoutCartStorage,
  runManualUpiOrderRequest,
  runRazorpayOrderRequest,
} from "@/features/checkout/checkout-helpers";

import type { CheckoutLineItemView } from "@/features/checkout/checkout-types";
import type { AppResult } from "@/lib/errors/app-error";
import type { RazorpayLaunchPayload } from "@/lib/payments/razorpay-script";

export interface CheckoutSubmitInput {
  readonly cartItems: readonly CheckoutLineItemView[];
  readonly selectedAddressId: string;
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly idempotencyKey: string;
  readonly promoCode?: string | undefined;
  readonly useWalletCredits?: boolean | undefined;
}

/** Coordinates Razorpay & Manual/Wallet checkout submission transitions cleanly. */
export function useCheckoutSubmit(scheduleId: string, buildInput: () => CheckoutSubmitInput) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);

  async function handleRazorpayOrderRequest(): Promise<AppResult<RazorpayLaunchPayload>> {
    setSubmitError(null);
    setIsPlacing(true);
    try {
      const res = await runRazorpayOrderRequest(buildInput());
      if (!res.ok) {
        setSubmitError(res.error.message);
      } else if (res.data.settledByWallet) {
        clearCheckoutCartStorage(scheduleId);
        toast.success(`Order placed using ${brandConfig.name} Credits!`);
        router.push(routes.customer.orderDetail(res.data.targetId));
      }
      return res;
    } finally {
      setIsPlacing(false);
    }
  }

  async function handlePlaceOrder() {
    setSubmitError(null);
    setIsPlacing(true);
    try {
      const outcome = await runManualUpiOrderRequest(buildInput());
      if (!outcome.ok) {
        setSubmitError(outcome.message);
        toast.error(outcome.message);
        return;
      }
      toast.success(
        outcome.orderPlacedImmediately
          ? `Order placed using ${brandConfig.name} Credits!`
          : "Order created! Complete UPI payment to place your order."
      );
      router.push(routes.customer.orderDetail(outcome.orderId));
    } finally {
      setIsPlacing(false);
    }
  }

  return {
    submitError,
    setSubmitError,
    isPlacing,
    handleRazorpayOrderRequest,
    handlePlaceOrder,
  };
}
