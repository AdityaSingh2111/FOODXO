// src/features/checkout/checkout-promo-field.tsx
// Server-validated checkout promo input previewing exact INR paise discounts with fraud guards.
"use client";

import { CheckCircle2, Tag, X } from "lucide-react";
import { useState } from "react";

import { Button, Input } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { PromoPreviewResult } from "@/lib/domain/growth.types";

export interface CheckoutPromoFieldProps {
  readonly kitchenId: string;
  readonly subtotalPaise: number;
  readonly addressId?: string | undefined;
  readonly appliedPromo: PromoPreviewResult | null;
  readonly disabled?: boolean | undefined;
  readonly onApply: (promo: PromoPreviewResult) => void;
  readonly onRemove: () => void;
}

/** Validates promo codes live against `/api/promos/preview` and surfaces savings cleanly. */
export function CheckoutPromoField({
  kitchenId,
  subtotalPaise,
  addressId,
  appliedPromo,
  disabled = false,
  onApply,
  onRemove,
}: CheckoutPromoFieldProps) {
  const [codeInput, setCodeInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleApply(event: React.FormEvent) {
    event.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) {
      setErrorMsg("Enter a promo or referral code.");
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch(routes.api.promosPreview, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: clean,
          kitchenId,
          subtotalPaise,
          ...(addressId ? { addressId } : {}),
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        (PromoPreviewResult & { readonly error?: undefined }) | { readonly error?: string } | null;

      if (!res.ok || !payload || !("code" in payload)) {
        setErrorMsg(
          payload && "error" in payload && payload.error ? payload.error : "Invalid promo code."
        );
        return;
      }
      onApply(payload);
      setCodeInput("");
    } catch {
      setErrorMsg("Could not validate promo code right now.");
    } finally {
      setLoading(false);
    }
  }

  if (appliedPromo) {
    return (
      <div
        data-testid="applied-promo-pill"
        className="border-success/40 bg-success-bg flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-xs"
      >
        <div className="text-success flex min-w-0 items-center gap-1.5 font-semibold">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">
            {appliedPromo.code} saved {formatInrFromPaise(appliedPromo.discountPaise)}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={disabled}
          aria-label={`Remove promo ${appliedPromo.code}`}
          onClick={onRemove}
          className="text-text-secondary min-h-[var(--control-hit-size)] shrink-0 px-2"
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleApply(e)} className="space-y-1.5">
      <label
        htmlFor="checkout-promo-code"
        className="text-text-secondary flex items-center gap-1 text-xs font-semibold"
      >
        <Tag aria-hidden="true" className="size-3.5" />
        <span>Have a promo or referral code?</span>
      </label>
      <div className="flex gap-2">
        <Input
          id="checkout-promo-code"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          placeholder="ENTER CODE"
          maxLength={32}
          disabled={disabled || loading}
          className="uppercase"
        />
        <Button
          type="submit"
          variant="outline"
          size="md"
          isLoading={loading}
          loadingText="Checking"
          disabled={disabled || loading || subtotalPaise <= 0}
          className="min-h-[var(--control-hit-size)] shrink-0"
        >
          Apply
        </Button>
      </div>
      {errorMsg ? (
        <p role="alert" className="text-error text-xs font-medium">
          {errorMsg}
        </p>
      ) : null}
    </form>
  );
}
