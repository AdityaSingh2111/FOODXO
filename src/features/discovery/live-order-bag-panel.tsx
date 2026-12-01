// src/features/discovery/live-order-bag-panel.tsx
// Reusable live order bag panel with +/- quantity steppers and free-delivery progress bar.
"use client";

import { CheckCircle2, Minus, Plus, ShoppingBag, Truck } from "lucide-react";
import Link from "next/link";

import { DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";

export interface LiveBagItemEntry {
  readonly item: ScheduleMenuItemView;
  readonly quantity: number;
}

export interface LiveOrderBagPanelProps {
  /** Kitchen display name anchored in the bag header. */
  readonly kitchenName: string;
  /** Currently active schedule label (e.g. `"Lunch · Mon, 30 Nov"`). */
  readonly activeScheduleLabel: string | null;
  /** Line items currently in the visitor's bag with quantity > 0. */
  readonly entries: readonly LiveBagItemEntry[];
  /** Total portions selected across all bag line items. */
  readonly selectedCount: number;
  /** Food subtotal in integer paise. */
  readonly subtotalPaise: number;
  /** Minimum food subtotal threshold in integer paise. */
  readonly minOrderPaise: number;
  /** Free-delivery threshold in integer paise (0 disables progress bar). */
  readonly freeDeliveryThresholdPaise: number;
  /** True when the active schedule cutoff passed or kitchen paused ordering. */
  readonly slotDisabled: boolean;
  /** True when checkout CTA is ready to navigate with a valid active cart. */
  readonly canProceed: boolean;
  /** Serialized `/checkout` URL carrying kitchen, schedule, and items query string. */
  readonly checkoutHref: string;
  /** Adjusts item quantity by +1 or -1. */
  readonly onAdjustQuantity: (item: ScheduleMenuItemView, delta: number) => void;
  /** Hides internal header when hosted inside a mobile BottomSheet dialog header. */
  readonly showHeader?: boolean | undefined;
}

/**
 * Interactive order bag panel shared between the desktop 35% sticky sidebar
 * and the mobile slide-up bottom sheet drawer.
 */
export function LiveOrderBagPanel({
  kitchenName,
  activeScheduleLabel,
  entries,
  selectedCount,
  subtotalPaise,
  minOrderPaise,
  freeDeliveryThresholdPaise,
  slotDisabled,
  canProceed,
  checkoutHref,
  onAdjustQuantity,
  showHeader = true,
}: LiveOrderBagPanelProps) {
  const hasFreeDeliveryGoal = freeDeliveryThresholdPaise > 0;
  const remainingForFreeDelivery = Math.max(0, freeDeliveryThresholdPaise - subtotalPaise);
  const freeDeliveryUnlocked = hasFreeDeliveryGoal && remainingForFreeDelivery === 0;
  const progressPercent = hasFreeDeliveryGoal
    ? Math.min(100, Math.round((subtotalPaise / freeDeliveryThresholdPaise) * 100))
    : 0;

  return (
    <div className="space-y-4">
      {showHeader ? (
        <div className="border-border-subtle flex items-start justify-between gap-2 border-b pb-3">
          <div className="min-w-0">
            <h2
              id="live-bag-heading"
              className="font-display text-text-primary flex items-center gap-2 text-lg font-bold tracking-tight"
            >
              <ShoppingBag aria-hidden="true" className="text-primary size-4 shrink-0" />
              <span>Order bag</span>
            </h2>
            <p className="text-text-secondary truncate text-xs font-medium">
              {kitchenName}
              {activeScheduleLabel ? ` · ${activeScheduleLabel}` : ""}
            </p>
          </div>
          {selectedCount > 0 ? (
            <span className="bg-primary-subtle text-primary tabular-nums-currency rounded-[var(--badge-radius)] px-2.5 py-0.5 text-xs font-semibold">
              {selectedCount} {selectedCount === 1 ? "item" : "items"}
            </span>
          ) : null}
        </div>
      ) : null}

      {hasFreeDeliveryGoal ? (
        <div className="border-border-subtle bg-surface/90 space-y-2 rounded-[var(--radius-lg)] border p-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {freeDeliveryUnlocked ? (
              <CheckCircle2 aria-hidden="true" className="text-success size-4 shrink-0" />
            ) : (
              <Truck aria-hidden="true" className="text-primary size-4 shrink-0" />
            )}
            <span className={cn(freeDeliveryUnlocked ? "text-success" : "text-text-primary")}>
              {freeDeliveryUnlocked
                ? "Unlocked! Free delivery on this order"
                : subtotalPaise > 0
                  ? `Add ${formatInrFromPaise(remainingForFreeDelivery)} more for free delivery`
                  : `Free delivery on orders of ${formatInrFromPaise(freeDeliveryThresholdPaise)}+`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Free delivery threshold progress"
            aria-valuemin={0}
            aria-valuemax={freeDeliveryThresholdPaise}
            aria-valuenow={Math.min(subtotalPaise, freeDeliveryThresholdPaise)}
            className="bg-surface-muted h-2 w-full overflow-hidden rounded-full"
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-[var(--duration-base)] motion-reduce:transition-none",
                freeDeliveryUnlocked ? "bg-success" : "bg-primary"
              )}
              style={{ width: `${String(progressPercent)}%` }}
            />
          </div>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <div className="border-border-subtle bg-surface/60 rounded-[var(--radius-lg)] border border-dashed px-4 py-6 text-center">
          <p className="text-text-secondary text-sm font-medium">Your bag is empty</p>
          <p className="text-text-tertiary mt-1 text-xs">
            Select portions from an open meal slot to see live pricing and proceed to checkout.
          </p>
        </div>
      ) : (
        <ul aria-label="Selected dishes" className="divide-border-subtle divide-y">
          {entries.map(({ item, quantity }) => {
            const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
            return (
              <li
                key={item.menuScheduleItemId}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <DietaryMark dietaryType={item.dietaryType} showLabel={false} size="sm" />
                    <span className="text-text-primary truncate text-sm font-medium">
                      {item.name}
                    </span>
                  </div>
                  <p className="tabular-nums-currency text-text-secondary text-xs">
                    {formatInrFromPaise(item.unitPricePaise)} per portion
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    preventDoubleClick={false}
                    disabled={slotDisabled || quantity <= 0}
                    onClick={() => onAdjustQuantity(item, -1)}
                    aria-label={`Remove one ${item.name} from bag`}
                    className="min-w-[var(--btn-height-md)] px-0"
                  >
                    <Minus aria-hidden="true" className="size-3.5" />
                  </Button>
                  <span
                    aria-label={`${item.name} bag quantity`}
                    className="tabular-nums-currency text-text-primary min-w-6 text-center text-sm font-semibold"
                  >
                    {quantity}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    preventDoubleClick={false}
                    disabled={slotDisabled || quantity >= cap}
                    onClick={() => onAdjustQuantity(item, 1)}
                    aria-label={`Add one more ${item.name} in bag`}
                    className="min-w-[var(--btn-height-md)] px-0"
                  >
                    <Plus aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-border-subtle space-y-3 border-t pt-3">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-text-secondary font-medium">
            {selectedCount === 1 ? "1 item selected" : `${selectedCount} items selected`}
          </span>
          <MoneyDisplay amountPaise={subtotalPaise} size="lg" />
        </div>

        {selectedCount > 0 && subtotalPaise < minOrderPaise ? (
          <p role="status" className="text-warning text-xs font-medium">
            Minimum food order is {formatInrFromPaise(minOrderPaise)}
          </p>
        ) : (
          <p className="text-text-tertiary text-xs">
            Packaging, delivery fee &amp; verified totals calculated at checkout.
          </p>
        )}

        {canProceed ? (
          <Button asChild size="lg" className="w-full">
            <Link href={checkoutHref}>Proceed to checkout</Link>
          </Button>
        ) : (
          <Button type="button" size="lg" disabled className="w-full">
            Proceed to checkout
          </Button>
        )}
      </div>
    </div>
  );
}
