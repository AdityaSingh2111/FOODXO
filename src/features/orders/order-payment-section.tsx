// src/features/orders/order-payment-section.tsx
// Unified /orders/[id] payment launcher combining Razorpay instant checkout with Manual UPI fallback.
"use client";

import { useState } from "react";

import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  toast,
} from "@/components/ui";
import { RazorpayCheckoutButton } from "@/features/checkout/razorpay-checkout-button";
import { ManualUpiPanel } from "@/features/orders/manual-upi-panel";
import {
  createRazorpayOrderForExistingOrderAction,
  switchOrderToManualUpiAction,
} from "@/server/actions/payments.actions";

import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface OrderPaymentSectionProps {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderStatus: OrderStatus;
  readonly payment: {
    readonly id: string;
    readonly status: ManualUpiPaymentStatus;
    readonly amountPaise: number;
    readonly submittedUtr: string | null;
    readonly verificationNote: string | null;
  };
  readonly upiInstructions: {
    readonly merchantVpa: string | null;
    readonly merchantPayeeName: string | null;
  };
  readonly razorpayAvailable?: boolean | undefined;
  readonly manualUpiAvailable?: boolean | undefined;
}

/**
 * Renders Razorpay instant UPI/Card payment on `/orders/[id]` when enabled, while keeping
 * Stage-1 Manual UPI QR/UTR cleanly accessible as an instant toggleable circuit breaker.
 */
export function OrderPaymentSection({
  orderId,
  orderNumber,
  orderStatus,
  payment,
  upiInstructions,
  razorpayAvailable = false,
  manualUpiAvailable = true,
}: OrderPaymentSectionProps) {
  const [showManualFallback, setShowManualFallback] = useState(
    !razorpayAvailable || payment.status === "submitted" || payment.status === "under_review"
  );
  const [isSwitching, setIsSwitching] = useState(false);

  const canPayOnline =
    razorpayAvailable &&
    orderStatus === "awaiting_payment" &&
    (payment.status === "initiated" || payment.status === "rejected");

  async function handleEnableManualFallback() {
    if (showManualFallback) {
      setShowManualFallback(false);
      return;
    }
    setIsSwitching(true);
    try {
      const res = await switchOrderToManualUpiAction(orderId);
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      setShowManualFallback(true);
    } finally {
      setIsSwitching(false);
    }
  }

  return (
    <div className="space-y-3">
      {canPayOnline ? (
        <Card className="border-primary/25">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle className="text-base">Instant UPI &amp; Card Payment</CardTitle>
              <CardDescription>
                Order advances to kitchen confirmation immediately after payment.
              </CardDescription>
            </div>
            <Badge variant="success">Recommended</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <RazorpayCheckoutButton
              amountPaise={payment.amountPaise}
              onCreateGatewayOrder={() => createRazorpayOrderForExistingOrderAction(orderId)}
            />

            {manualUpiAvailable ? (
              <div className="border-border-subtle border-t pt-2">
                <button
                  type="button"
                  disabled={isSwitching}
                  onClick={() => void handleEnableManualFallback()}
                  className="text-text-link hover:text-primary-hover inline-flex min-h-[44px] items-center text-xs font-semibold hover:underline"
                >
                  {showManualFallback
                    ? "Hide Manual UPI QR fallback"
                    : isSwitching
                      ? "Switching to Manual UPI…"
                      : "Prefer Manual UPI QR / 12-digit UTR? Switch payment mode"}
                </button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {!canPayOnline || showManualFallback ? (
        <ManualUpiPanel
          orderId={orderId}
          paymentId={payment.id}
          orderNumber={orderNumber}
          orderStatus={orderStatus}
          paymentStatus={payment.status}
          amountPaise={payment.amountPaise}
          submittedUtr={payment.submittedUtr}
          verificationNote={payment.verificationNote}
          merchantVpa={upiInstructions.merchantVpa}
          merchantPayeeName={upiInstructions.merchantPayeeName}
        />
      ) : null}
    </div>
  );
}

