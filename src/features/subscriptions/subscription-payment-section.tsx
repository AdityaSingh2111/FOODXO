// src/features/subscriptions/subscription-payment-section.tsx
// Unified /subscriptions/[id] payment launcher hoisting Razorpay CTA + Manual UPI fallback.
"use client";

import { useState } from "react";

import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { RazorpayCheckoutButton } from "@/features/checkout/razorpay-checkout-button";
import { SubscriptionUpiPanel } from "@/features/subscriptions/subscription-upi-panel";
import { initiateRazorpaySubscriptionCheckoutAction } from "@/server/actions/subscriptions.actions";

import type { TiffinSubscriptionStatus } from "@/lib/validation";

export interface SubscriptionPaymentSectionProps {
  readonly subscriptionId: string;
  readonly subscriptionNumber: string;
  readonly status: TiffinSubscriptionStatus;
  readonly amountPaise: number;
  readonly merchantVpa: string | null;
  readonly merchantPayeeName: string | null;
  readonly submittedUtr: string | null;
  readonly adminNote: string | null;
  readonly razorpayAvailable?: boolean | undefined;
  readonly manualUpiAvailable?: boolean | undefined;
}

/**
 * Renders Razorpay instant payment on `/subscriptions/[id]` when active and configured,
 * preserving Manual UPI QR/UTR verification cleanly when toggled or when Razorpay is paused.
 */
export function SubscriptionPaymentSection({
  subscriptionId,
  subscriptionNumber,
  status,
  amountPaise,
  merchantVpa,
  merchantPayeeName,
  submittedUtr,
  adminNote,
  razorpayAvailable = false,
  manualUpiAvailable = true,
}: SubscriptionPaymentSectionProps) {
  const [showManualFallback, setShowManualFallback] = useState(
    !razorpayAvailable || status !== "awaiting_payment"
  );
  const [gatewayError, setGatewayError] = useState<string | null>(null);

  const canPayOnline = razorpayAvailable && status === "awaiting_payment";

  return (
    <div className="space-y-3">
      {gatewayError ? (
        <div
          role="alert"
          className="border-warning/35 bg-warning-bg text-warning rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs font-medium"
        >
          {gatewayError}
        </div>
      ) : null}
      {canPayOnline ? (
        <Card className="border-primary/25">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle className="text-base">Activate Tiffin Plan Instantly</CardTitle>
              <CardDescription>
                Pay via UPI Intent or Card — skip &amp; schedule controls unlock only after payment
                confirmation.
              </CardDescription>
            </div>
            <Badge variant="success">Instant</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <RazorpayCheckoutButton
              amountPaise={amountPaise}
              onCreateGatewayOrder={() =>
                initiateRazorpaySubscriptionCheckoutAction({ subscriptionId })
              }
              onError={setGatewayError}
            />

            {manualUpiAvailable ? (
              <div className="border-border-subtle border-t pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualFallback((prev) => !prev)}
                  className="text-text-link hover:text-primary-hover inline-flex min-h-[44px] items-center text-xs font-semibold hover:underline"
                >
                  {showManualFallback
                    ? "Hide Manual UPI QR fallback"
                    : "Or pay manually via UPI QR & 12-digit UTR"}
                </button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {!canPayOnline || showManualFallback ? (
        <SubscriptionUpiPanel
          subscriptionId={subscriptionId}
          subscriptionNumber={subscriptionNumber}
          status={status}
          amountPaise={amountPaise}
          merchantVpa={merchantVpa}
          merchantPayeeName={merchantPayeeName}
          submittedUtr={submittedUtr}
          adminNote={adminNote}
        />
      ) : null}
    </div>
  );
}
