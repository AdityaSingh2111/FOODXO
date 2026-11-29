// src/features/discovery/schedule-cart-builder.tsx
// Interactive published meal-schedule portion selector respecting stock limits, cut-off times, and checkout handoff.
"use client";

import { ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";

import { CutoffCountdownBanner } from "@/components/patterns";
import { EmptyState, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";
import { isBeforeCutoff } from "@/lib/utils/time";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";

export type { ScheduleMenuItemView };

export interface KitchenScheduleView {
  readonly id: string;
  readonly serviceDate: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
  readonly items: readonly ScheduleMenuItemView[];
}

export interface ScheduleCartBuilderProps {
  /** Approved kitchen UUID. */
  kitchenId: string;
  /** Kitchen display name used in user feedback. */
  kitchenName: string;
  /** Whether the chef is currently accepting incoming orders. */
  isAcceptingOrders: boolean;
  /** Published schedules with dish items and remaining portions. */
  schedules: readonly KitchenScheduleView[];
  /** Authoritative minimum food subtotal required for checkout. */
  minOrderPaise: number;
}

interface CartSelectionState {
  readonly scheduleId: string | null;
  readonly quantities: Record<string, number>;
}

function encodeCartItemsQuery(quantities: Record<string, number>): string {
  return Object.entries(quantities)
    .filter(([, qty]) => qty > 0)
    .map(([itemId, qty]) => `${itemId}:${String(qty)}`)
    .join(",");
}

/**
 * Displays published schedules for a home kitchen with live IST cut-off banners,
 * portion cards, sessionStorage persistence, and a sticky checkout summary bar.
 */
export function ScheduleCartBuilder({
  kitchenId,
  kitchenName,
  isAcceptingOrders,
  schedules,
  minOrderPaise,
}: ScheduleCartBuilderProps) {
  const [selection, setSelection] = useState<CartSelectionState>({
    scheduleId: schedules[0]?.id ?? null,
    quantities: {},
  });

  useEffect(() => {
    if (!selection.scheduleId) {
      return;
    }
    const key = `homefood.cart.${selection.scheduleId}`;
    try {
      const hasAny = Object.values(selection.quantities).some((qty) => qty > 0);
      if (!hasAny) {
        window.sessionStorage.removeItem(key);
        return;
      }
      window.sessionStorage.setItem(
        key,
        JSON.stringify({ kitchenId, quantities: selection.quantities })
      );
    } catch {
      // sessionStorage may be disabled in private contexts; URL parameters preserve cart handoff.
    }
  }, [kitchenId, selection]);

  function updateQuantity(
    schedule: KitchenScheduleView,
    item: ScheduleMenuItemView,
    delta: number
  ) {
    const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
    setSelection((prev) => {
      const switchingSchedule = prev.scheduleId !== null && prev.scheduleId !== schedule.id;
      const baseQuantities = switchingSchedule ? {} : prev.quantities;
      const currentQty = baseQuantities[item.menuScheduleItemId] ?? 0;
      const nextQty = Math.min(cap, Math.max(0, currentQty + delta));

      if (switchingSchedule && delta > 0 && Object.values(prev.quantities).some((q) => q > 0)) {
        toast.info(`Switched cart to ${schedule.mealSlot} slot from ${kitchenName}.`);
      }

      if (nextQty === 0) {
        const rest = { ...baseQuantities };
        delete rest[item.menuScheduleItemId];
        return { scheduleId: schedule.id, quantities: rest };
      }

      return {
        scheduleId: schedule.id,
        quantities: { ...baseQuantities, [item.menuScheduleItemId]: nextQty },
      };
    });
  }

  if (schedules.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="size-5" />}
        title="No published meal schedules yet"
        description="This chef has not published an active ordering window yet. Check back shortly."
      />
    );
  }

  const now = new Date();
  const activeSchedule = schedules.find((entry) => entry.id === selection.scheduleId) ?? null;

  let selectedCount = 0;
  let subtotalPaise = 0;
  if (activeSchedule) {
    for (const item of activeSchedule.items) {
      const qty = selection.quantities[item.menuScheduleItemId] ?? 0;
      if (qty > 0) {
        selectedCount += qty;
        subtotalPaise += item.unitPricePaise * qty;
      }
    }
  }

  const encodedItems = encodeCartItemsQuery(selection.quantities);
  const canProceed =
    activeSchedule !== null &&
    isAcceptingOrders &&
    isBeforeCutoff(now, new Date(activeSchedule.orderCutoffAt)) &&
    selectedCount > 0 &&
    subtotalPaise >= minOrderPaise;

  const checkoutHref =
    activeSchedule && encodedItems
      ? `${routes.customer.checkout}?kitchenId=${encodeURIComponent(kitchenId)}&scheduleId=${encodeURIComponent(activeSchedule.id)}&items=${encodeURIComponent(encodedItems)}`
      : routes.customer.checkout;

  return (
    <div className="space-y-6">
      {!isAcceptingOrders ? (
        <div
          role="status"
          className="border-warning/35 bg-warning-bg text-warning rounded-[var(--card-radius)] border px-4 py-3 text-sm font-medium"
        >
          This kitchen is temporarily paused and not accepting new orders right now.
        </div>
      ) : null}

      {schedules.map((schedule) => {
        const isOpen = isBeforeCutoff(now, new Date(schedule.orderCutoffAt));
        const slotDisabled = !isOpen || !isAcceptingOrders;
        const scheduleLabel = `${schedule.mealSlot.toUpperCase()} · ${formatIstServiceDate(schedule.serviceDate)}`;

        return (
          <section
            key={schedule.id}
            aria-labelledby={`schedule-heading-${schedule.id}`}
            className="space-y-4"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id={`schedule-heading-${schedule.id}`}
                  className="font-display text-text-primary text-lg font-semibold capitalize sm:text-xl"
                >
                  {schedule.mealSlot} — {formatIstServiceDate(schedule.serviceDate)}
                </h2>
                <span className="text-text-secondary text-sm">
                  Delivery:{" "}
                  {formatIstTimeRange(schedule.deliveryWindowStart, schedule.deliveryWindowEnd)}
                </span>
              </div>
              <CutoffCountdownBanner cutoffAt={schedule.orderCutoffAt} slotLabel={scheduleLabel} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {schedule.items.map((item) => (
                <ScheduleDishCard
                  key={item.menuScheduleItemId}
                  item={item}
                  quantity={
                    selection.scheduleId === schedule.id
                      ? (selection.quantities[item.menuScheduleItemId] ?? 0)
                      : 0
                  }
                  slotDisabled={slotDisabled}
                  onAdjustQuantity={(delta) => updateQuantity(schedule, item, delta)}
                />
              ))}
            </div>
          </section>
        );
      })}

      <ScheduleStickyBar
        selectedCount={selectedCount}
        subtotalPaise={subtotalPaise}
        minOrderPaise={minOrderPaise}
        canProceed={canProceed}
        checkoutHref={checkoutHref}
      />
    </div>
  );
}
