// src/features/admin/admin-promo-create-card.tsx
// Promo code campaign creation form card for the AAL2 Admin Promos console.
"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";

export interface CreatePromoDraftPayload {
  readonly code: string;
  readonly title: string;
  readonly discountType: "flat_paise" | "percent_bps";
  readonly discountValue: number;
  readonly maxDiscountPaise: number | null;
  readonly minOrderPaise: number;
  readonly firstOrderOnly: boolean;
  readonly maxTotalRedemptions: number | null;
  readonly maxPerUser: number;
}

export interface AdminPromoCreateCardProps {
  readonly isPending: boolean;
  readonly feedback: { readonly tone: "danger" | "success"; readonly msg: string } | null;
  readonly onSubmit: (payload: CreatePromoDraftPayload, resetForm: () => void) => void;
}

/** Form card for configuring capped flat/percent discounts with first-order anti-fraud options. */
export function AdminPromoCreateCard({ isPending, feedback, onSubmit }: AdminPromoCreateCardProps) {
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [discountType, setDiscountType] = useState<"flat_paise" | "percent_bps">("flat_paise");
  const [discountAmount, setDiscountAmount] = useState("50");
  const [maxDiscountRupees, setMaxDiscountRupees] = useState("100");
  const [minOrderRupees, setMinOrderRupees] = useState("199");
  const [maxTotal, setMaxTotal] = useState("200");
  const [firstOrderOnly, setFirstOrderOnly] = useState(true);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const numericDiscount = Number(discountAmount);
    onSubmit(
      {
        code,
        title,
        discountType,
        discountValue: Math.round(numericDiscount * 100),
        maxDiscountPaise:
          discountType === "percent_bps" && Number(maxDiscountRupees) > 0
            ? Math.round(Number(maxDiscountRupees) * 100)
            : null,
        minOrderPaise: Math.max(0, Math.round(Number(minOrderRupees || 0) * 100)),
        firstOrderOnly,
        maxTotalRedemptions: Number(maxTotal) > 0 ? Math.round(Number(maxTotal)) : null,
        maxPerUser: 1,
      },
      () => {
        setCode("");
        setTitle("");
      }
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Plus aria-hidden="true" className="text-primary size-4" />
          <span>Create Promo Code Campaign</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {feedback ? (
            <div
              role={feedback.tone === "danger" ? "alert" : "status"}
              className={
                feedback.tone === "danger"
                  ? "border-error/30 bg-error-bg text-error rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
                  : "border-success/30 bg-success-bg text-success rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
              }
            >
              {feedback.msg}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="promo-code-input"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                Promo Code
              </label>
              <Input
                id="promo-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="WELCOME50"
                required
                className="uppercase"
              />
            </div>
            <div>
              <label
                htmlFor="promo-title-input"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                Campaign Title
              </label>
              <Input
                id="promo-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Flat ₹50 off first home meal"
                required
              />
            </div>
            <div>
              <label
                htmlFor="promo-type-select"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                Discount Type
              </label>
              <select
                id="promo-type-select"
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value === "percent_bps" ? "percent_bps" : "flat_paise")
                }
                className="border-border-subtle bg-surface text-text-primary h-[var(--control-hit-size)] w-full rounded-[var(--radius-sm)] border px-3 text-sm"
              >
                <option value="flat_paise">Flat ₹ off</option>
                <option value="percent_bps">Percentage % off (capped)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="promo-value-input"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                {discountType === "flat_paise" ? "Discount (₹)" : "Discount (%)"}
              </label>
              <Input
                id="promo-value-input"
                type="number"
                min={1}
                max={discountType === "flat_paise" ? 5000 : 90}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                required
              />
            </div>
            {discountType === "percent_bps" ? (
              <div>
                <label
                  htmlFor="promo-cap-input"
                  className="text-text-secondary mb-1 block text-xs font-semibold"
                >
                  Max Discount Cap (₹)
                </label>
                <Input
                  id="promo-cap-input"
                  type="number"
                  min={1}
                  value={maxDiscountRupees}
                  onChange={(e) => setMaxDiscountRupees(e.target.value)}
                />
              </div>
            ) : null}
            <div>
              <label
                htmlFor="promo-min-order-input"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                Min Order Subtotal (₹)
              </label>
              <Input
                id="promo-min-order-input"
                type="number"
                min={0}
                value={minOrderRupees}
                onChange={(e) => setMinOrderRupees(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="promo-max-total-input"
                className="text-text-secondary mb-1 block text-xs font-semibold"
              >
                Global Budget Cap (Redemptions)
              </label>
              <Input
                id="promo-max-total-input"
                type="number"
                min={1}
                value={maxTotal}
                onChange={(e) => setMaxTotal(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[var(--control-hit-size)] cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={firstOrderOnly}
                onChange={(e) => setFirstOrderOnly(e.target.checked)}
                className="size-4"
              />
              <span>Restrict to first-time diners &amp; unique addresses</span>
            </label>
            <Button type="submit" disabled={isPending} className="min-h-[var(--control-hit-size)]">
              Create Promo
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
