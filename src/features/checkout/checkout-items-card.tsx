// src/features/checkout/checkout-items-card.tsx
// Checkout order items list with inline quantity steppers and menu backlink.
"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";

import { DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { CheckoutLineItemView } from "@/features/checkout/checkout-types";

export interface CheckoutItemsCardProps {
  readonly items: readonly CheckoutLineItemView[];
  readonly kitchenSlug: string;
  readonly disabled: boolean;
  readonly onAdjustQuantity: (menuScheduleItemId: string, delta: number) => void;
}

/** Displays checkout dish lines with 44px touch-target steppers for pre-payment quantity edits. */
export function CheckoutItemsCard({
  items,
  kitchenSlug,
  disabled,
  onAdjustQuantity,
}: CheckoutItemsCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Items in your order</CardTitle>
        <Link
          href={routes.public.kitchen(kitchenSlug)}
          className="text-brand-primary text-xs font-semibold hover:underline"
        >
          Add more
        </Link>
      </CardHeader>
      <CardContent className="divide-border-subtle divide-y">
        {items.map((item) => {
          const maxQty = item.maxAllowed ?? Math.max(10, item.quantity);

          return (
            <div
              key={item.menuScheduleItemId}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2">
                  <DietaryMark dietaryType={item.dietaryType} showLabel={false} />
                  <p className="text-text-primary text-sm font-semibold">{item.name}</p>
                </div>
                <p className="text-text-secondary text-xs">
                  {formatInrFromPaise(item.unitPricePaise)} · {item.portionDescription}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="border-border-subtle bg-surface-muted/50 inline-flex items-center rounded-[var(--radius-md)] border">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    preventDoubleClick={false}
                    disabled={disabled}
                    onClick={() => onAdjustQuantity(item.menuScheduleItemId, -1)}
                    aria-label={`Decrease quantity for ${item.name}`}
                    className="text-text-primary h-11 w-11 min-w-11 px-0"
                  >
                    <Minus aria-hidden="true" className="size-4" />
                  </Button>
                  <span
                    aria-live="polite"
                    className="text-text-primary min-w-6 text-center text-sm font-bold tabular-nums"
                  >
                    {item.quantity}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    preventDoubleClick={false}
                    disabled={disabled || item.quantity >= maxQty}
                    onClick={() => onAdjustQuantity(item.menuScheduleItemId, 1)}
                    aria-label={`Increase quantity for ${item.name}`}
                    className="text-text-primary h-11 w-11 min-w-11 px-0"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                  </Button>
                </div>
                <div className="min-w-[3.75rem] text-right">
                  <MoneyDisplay amountPaise={item.unitPricePaise * item.quantity} size="sm" />
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Displays calm recovery state when all items are removed during checkout review. */
export function CheckoutEmptyBagCard({
  kitchenName,
  kitchenSlug,
}: {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
}) {
  return (
    <Card>
      <CardContent className="space-y-3 py-8 text-center">
        <p className="text-text-primary text-base font-semibold">Your checkout bag is empty</p>
        <p className="text-text-secondary text-sm">
          Head back to {kitchenName} to add dishes to your meal slot.
        </p>
        <Button asChild size="md">
          <Link href={routes.public.kitchen(kitchenSlug)}>Browse menu</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
