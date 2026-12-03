// src/features/checkout/razorpay-checkout-button.tsx
// Accessible 48px Razorpay payment trigger with lazy script load and server HMAC verification.
"use client";

import { CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { launchRazorpayModal } from "@/lib/payments/razorpay-script";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { AppResult } from "@/lib/errors/app-error";
import type {
  RazorpayCheckoutSuccessPayload,
  RazorpayLaunchPayload,
} from "@/lib/payments/razorpay-script";

export interface RazorpayCheckoutButtonProps {
  readonly amountPaise: number;
  readonly onCreateGatewayOrder: () => Promise<AppResult<RazorpayLaunchPayload>>;
  readonly disabled?: boolean | undefined;
  readonly redirectOnDismiss?: boolean | undefined;
  readonly onBeforeModalOpen?: ((launch: RazorpayLaunchPayload) => void) | undefined;
  readonly onError?: ((message: string) => void) | undefined;
  readonly className?: string | undefined;
}

/** Lazy-loads Razorpay Checkout ONLY when clicked, verifies completion via `/api/payments/razorpay/verify`. */
export function RazorpayCheckoutButton({
  amountPaise,
  onCreateGatewayOrder,
  disabled = false,
  redirectOnDismiss = false,
  onBeforeModalOpen,
  onError,
  className,
}: RazorpayCheckoutButtonProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<"idle" | "creating" | "verifying">("idle");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleVerifiedCallback(
    launch: RazorpayLaunchPayload,
    resPayload: RazorpayCheckoutSuccessPayload
  ) {
    setPhase("verifying");
    setStatusMessage("Confirming payment with bank & server…");
    const fallbackUrl =
      launch.targetType === "subscription"
        ? routes.customer.subscriptionDetail(launch.targetId)
        : routes.customer.orderDetail(launch.targetId);

    try {
      const response = await fetch(routes.api.razorpayVerify, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razorpayOrderId: resPayload.razorpay_order_id,
          razorpayPaymentId: resPayload.razorpay_payment_id,
          razorpaySignature: resPayload.razorpay_signature,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        readonly ok?: boolean;
        readonly verified?: boolean;
        readonly redirectUrl?: string;
        readonly error?: string;
      } | null;

      if (response.ok && body?.ok && body.verified) {
        toast.success("Payment confirmed!");
        router.push(body.redirectUrl ?? fallbackUrl);
        router.refresh();
        return;
      }

      if (response.ok && body?.ok) {
        setStatusMessage(
          "Payment submitted! Waiting for gateway settlement webhook — redirecting shortly."
        );
        router.push(body.redirectUrl ?? fallbackUrl);
        router.refresh();
        return;
      }

      const msg = body?.error ?? "Verification delayed — webhook will reconcile within minutes.";
      setStatusMessage(msg);
      onError?.(msg);
      router.push(fallbackUrl);
    } catch {
      const fallbackMsg =
        "Connection dropped while verifying — your order is reserved and webhook will confirm shortly.";
      setStatusMessage(fallbackMsg);
      onError?.(fallbackMsg);
      router.push(fallbackUrl);
    } finally {
      setPhase("idle");
    }
  }

  async function handleStartPayment() {
    setStatusMessage(null);
    setPhase("creating");
    try {
      const result = await onCreateGatewayOrder();
      if (!result.ok) {
        onError?.(result.error.message);
        toast.error(result.error.message);
        setPhase("idle");
        return;
      }

      const launch = result.data;
      onBeforeModalOpen?.(launch);
      setPhase("idle");

      await launchRazorpayModal({
        launch,
        onSuccess: (payload) => {
          void handleVerifiedCallback(launch, payload);
        },
        onDismiss: () => {
          const msg = "Checkout closed before completion. Retry anytime or use Manual UPI.";
          setStatusMessage(msg);
          if (redirectOnDismiss) {
            const url =
              launch.targetType === "subscription"
                ? routes.customer.subscriptionDetail(launch.targetId)
                : routes.customer.orderDetail(launch.targetId);
            router.push(url);
          }
        },
        onPaymentFailed: (reason) => {
          setStatusMessage(reason);
          onError?.(reason);
        },
      });
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Unable to open Razorpay Checkout. You may use Manual UPI.";
      setStatusMessage(msg);
      onError?.(msg);
      toast.error(msg);
      setPhase("idle");
    }
  }

  const isBusy = phase !== "idle";
  const ctaLabel = `Pay ${formatInrFromPaise(amountPaise)} via UPI / Card`;

  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="lg"
        disabled={disabled || isBusy}
        onClick={() => void handleStartPayment()}
        className={`tabular-nums-currency min-h-[48px] w-full ${className ?? ""}`}
      >
        {isBusy ? (
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <CreditCard aria-hidden="true" className="size-4" />
        )}
        <span>
          {phase === "verifying"
            ? "Confirming payment..."
            : phase === "creating"
              ? "Opening payment..."
              : ctaLabel}
        </span>
      </Button>

      <p className="text-text-tertiary flex items-center justify-center gap-1.5 text-xs">
        <ShieldCheck aria-hidden="true" className="text-success size-3.5 shrink-0" />
        <span>Instant UPI Intent &amp; Cards · Secured by Razorpay</span>
      </p>

      {statusMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="border-border-subtle bg-surface-muted text-text-secondary rounded-[var(--radius-md)] border px-3 py-2 text-xs"
        >
          {statusMessage}
        </p>
      ) : null}
    </div>
  );
}

