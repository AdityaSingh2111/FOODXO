// src/features/orders/order-actions-panel.tsx
// Customer self-cancellation confirmation dialog and verified-payment manual refund entry point.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Textarea,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { RefundRequestModal } from "@/features/orders/refund-request-modal";
import { evaluateCustomerCancellation } from "@/lib/domain/policy.engine";
import { cancelCustomerOrderAction } from "@/server/actions/orders.actions";

import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface OrderActionsPanelProps {
  readonly orderId: string;
  readonly orderStatus: OrderStatus;
  readonly paymentId?: string | null | undefined;
  readonly paymentStatus?: ManualUpiPaymentStatus | null | undefined;
  readonly remainingRefundablePaise: number;
  readonly cancelBeforeAccept: boolean;
  readonly cancelCutoffMinutes: number;
  readonly deliveryWindowStart: string;
}

/**
 * Renders policy-gated order cancellation (`ConfirmDialog`) and launches `RefundRequestModal`.
 */
export function OrderActionsPanel({
  orderId,
  orderStatus,
  paymentId,
  paymentStatus,
  remainingRefundablePaise,
  cancelBeforeAccept,
  cancelCutoffMinutes,
  deliveryWindowStart,
}: OrderActionsPanelProps) {
  const router = useRouter();

  const cancellationDecision =
    orderStatus === "awaiting_payment"
      ? { ok: true as const }
      : evaluateCustomerCancellation({
          orderStatus,
          cancelBeforeAccept,
          cancelCutoffMinutes,
          now: new Date(),
          deliveryWindowStart: new Date(deliveryWindowStart),
        });

  const canCancel = cancellationDecision.ok;
  const canRequestRefund =
    Boolean(paymentId) && paymentStatus === "verified" && remainingRefundablePaise > 0;

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);

  if (
    !canCancel &&
    !canRequestRefund &&
    (orderStatus === "cancelled" || orderStatus === "rejected" || orderStatus === "expired")
  ) {
    return null;
  }

  async function handleConfirmCancel() {
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setCancelError("Please enter a cancellation reason (at least 3 characters).");
      return;
    }

    setCancelError(null);
    setIsCancelling(true);
    try {
      const result = await cancelCustomerOrderAction(orderId, trimmed);
      if (!result.ok) {
        setCancelError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success("Order cancelled.");
      setCancelOpen(false);
      router.refresh();
    } catch {
      const fallback = "Unable to cancel order right now.";
      setCancelError(fallback);
      toast.error(fallback);
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Order actions</CardTitle>
        <CardDescription>
          Self-service cancellation and manual refund requests follow slot cut-off and verified
          payment policies.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {canCancel || canRequestRefund ? (
          <div className="flex flex-wrap gap-3">
            {canCancel ? (
              <Button
                type="button"
                variant="destructive"
                size="md"
                onClick={() => setCancelOpen(true)}
              >
                Cancel order
              </Button>
            ) : null}

            {canRequestRefund ? (
              <Button type="button" variant="outline" size="md" onClick={() => setRefundOpen(true)}>
                Request manual refund
              </Button>
            ) : null}
          </div>
        ) : null}

        {!cancellationDecision.ok ? (
          <div className="space-y-1.5">
            <p className="text-text-tertiary text-xs">{cancellationDecision.error.message}</p>
            <p className="text-text-secondary text-xs">
              Need help with this order?{" "}
              <Link
                href={routes.public.support}
                className="text-text-link font-medium underline underline-offset-4"
              >
                Contact Support
              </Link>
            </p>
          </div>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this order?"
        description="Reserved kitchen portions will be released immediately upon cancellation."
        confirmLabel="Confirm cancellation"
        tone="destructive"
        isLoading={isCancelling}
        onConfirm={() => {
          void handleConfirmCancel();
        }}
      >
        <div className="space-y-2">
          <label
            htmlFor="cancel-order-reason"
            className="text-text-primary block text-sm font-medium"
          >
            Cancellation reason
          </label>
          <Textarea
            id="cancel-order-reason"
            value={cancelReason}
            onChange={(event) => {
              setCancelReason(event.target.value);
              if (cancelError) setCancelError(null);
            }}
            error={Boolean(cancelError)}
            placeholder="Need to reschedule or change items"
          />
          {cancelError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {cancelError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>

      {paymentId ? (
        <RefundRequestModal
          open={refundOpen}
          onOpenChange={setRefundOpen}
          orderId={orderId}
          paymentId={paymentId}
          remainingRefundablePaise={remainingRefundablePaise}
          onSubmitted={() => router.refresh()}
        />
      ) : null}
    </Card>
  );
}
