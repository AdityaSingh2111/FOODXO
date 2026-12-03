// src/features/checkout/checkout-method-selector.tsx
// Accessible payment rail selector letting customers choose Razorpay instant UPI or Manual UPI.
"use client";

import { CreditCard, QrCode } from "lucide-react";

import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export type SelectedCheckoutRail = "razorpay" | "manual_upi";

export interface CheckoutMethodSelectorProps {
  readonly value: SelectedCheckoutRail;
  readonly onChange: (rail: SelectedCheckoutRail) => void;
  readonly disabled?: boolean | undefined;
}

/** Accessible 44px+ radiogroup switching between instant Razorpay and Manual UPI QR fallback. */
export function CheckoutMethodSelector({
  value,
  onChange,
  disabled = false,
}: CheckoutMethodSelectorProps) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-text-primary text-xs font-semibold tracking-wide uppercase">
        Payment method
      </legend>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
        <label
          className={cn(
            "flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 text-sm transition-colors",
            value === "razorpay"
              ? "border-primary bg-primary/5 text-text-primary"
              : "border-border-subtle bg-surface text-text-secondary hover:bg-surface-muted"
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <input
              type="radio"
              name="checkout-payment-method"
              value="razorpay"
              checked={value === "razorpay"}
              onChange={() => onChange("razorpay")}
              className="accent-primary size-4 shrink-0"
            />
            <CreditCard aria-hidden="true" className="text-primary size-4 shrink-0" />
            <span className="truncate font-medium">UPI / Cards</span>
          </span>
          <Badge variant="success" className="shrink-0">
            Instant
          </Badge>
        </label>

        <label
          className={cn(
            "flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 text-sm transition-colors",
            value === "manual_upi"
              ? "border-primary bg-primary/5 text-text-primary"
              : "border-border-subtle bg-surface text-text-secondary hover:bg-surface-muted"
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <input
              type="radio"
              name="checkout-payment-method"
              value="manual_upi"
              checked={value === "manual_upi"}
              onChange={() => onChange("manual_upi")}
              className="accent-primary size-4 shrink-0"
            />
            <QrCode aria-hidden="true" className="text-text-secondary size-4 shrink-0" />
            <span className="truncate font-medium">Manual UPI QR</span>
          </span>
          <Badge variant="neutral" className="shrink-0">
            Fallback
          </Badge>
        </label>
      </div>
    </fieldset>
  );
}

