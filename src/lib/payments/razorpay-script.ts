// src/lib/payments/razorpay-script.ts
// Lazy-loading browser wrapper for Razorpay Standard Checkout and shared client payment types.
"use client";

import { brandConfig } from "@/config/brand";

const RAZORPAY_CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface PaymentGatewayAvailability {
  readonly razorpayAvailable: boolean;
  readonly manualUpiAvailable: boolean;
  readonly keyId: string | null;
}

export interface RazorpayLaunchPayload {
  readonly settledByWallet?: boolean | undefined;
  readonly paymentId: string;
  readonly targetType: "order" | "subscription";
  readonly targetId: string;
  readonly referenceNumber: string;
  readonly razorpayOrderId: string;
  readonly amountPaise: number;
  readonly currency: "INR";
  readonly keyId: string;
  readonly prefill: {
    readonly name: string;
    readonly email?: string | undefined;
  };
}

export interface RazorpayCheckoutSuccessPayload {
  readonly razorpay_payment_id: string;
  readonly razorpay_order_id: string;
  readonly razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on?: (event: string, cb: () => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

let scriptPromise: Promise<void> | null = null;

/** Resets internal script cache cleanly for deterministic unit tests. */
export function resetRazorpayScriptLoaderForTests(): void {
  scriptPromise = null;
}

/**
 * Dynamically injects Razorpay Checkout script ONLY on explicit user payment click
 * so marketing/discovery pages never incur third-party script weight.
 */
export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout runs in the browser only."));
  }

  const win = window as unknown as { readonly Razorpay?: RazorpayConstructor };
  if (typeof win.Razorpay === "function") {
    return Promise.resolve();
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SRC}"]`
    );
    if (existing && typeof win.Razorpay === "function") {
      resolve();
      return;
    }

    const script = existing ?? document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SRC;
    script.async = true;

    const handleLoad = () => resolve();
    const handleError = () => {
      scriptPromise = null;
      reject(new Error("Unable to load Razorpay Checkout right now."));
    };

    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    if (!existing) {
      document.head.appendChild(script);
    }
  });

  return scriptPromise;
}

/** Instantiates and opens the Razorpay Standard Checkout modal with `brandConfig` identity. */
export async function launchRazorpayModal(input: {
  readonly launch: RazorpayLaunchPayload;
  readonly onSuccess: (payload: RazorpayCheckoutSuccessPayload) => void;
  readonly onDismiss: () => void;
  readonly onPaymentFailed?: ((reason: string) => void) | undefined;
}): Promise<void> {
  await loadRazorpayCheckoutScript();
  const win = window as unknown as { readonly Razorpay?: RazorpayConstructor };
  if (typeof win.Razorpay !== "function") {
    throw new Error("Razorpay script loaded without global constructor.");
  }

  const description =
    input.launch.targetType === "subscription"
      ? `Tiffin Plan ${input.launch.referenceNumber}`
      : `Meal Order ${input.launch.referenceNumber}`;

  let settled = false;
  let lastFailureReason: string | null = null;

  const instance = new win.Razorpay({
    key: input.launch.keyId,
    amount: input.launch.amountPaise,
    currency: input.launch.currency,
    name: brandConfig.name,
    description,
    order_id: input.launch.razorpayOrderId,
    prefill: input.launch.prefill,
    theme: { color: brandConfig.theme.themeColor },
    handler: (response: RazorpayCheckoutSuccessPayload) => {
      settled = true;
      input.onSuccess(response);
    },
    modal: {
      ondismiss: () => {
        if (settled) return;
        if (lastFailureReason) {
          input.onPaymentFailed?.(lastFailureReason);
        }
        input.onDismiss();
      },
    },
  });

  instance.on?.("payment.failed", () => {
    const reason = "Payment not completed — retry or switch payment method.";
    lastFailureReason = reason;
    input.onPaymentFailed?.(reason);
  });
  instance.open();
}
