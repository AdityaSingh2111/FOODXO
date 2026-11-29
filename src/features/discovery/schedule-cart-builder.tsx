// src/features/discovery/schedule-cart-builder.tsx
// Desktop split-pane (65/35) storefront and mobile slide-up drawer portion cart builder.
"use client";

import { ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";

import {
  Button,
  EmptyState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@/components/ui";
import { runtimeFallbackDefaults } from "@/config/defaults";
import { LiveOrderBagPanel } from "@/features/discovery/live-order-bag-panel";
import { ScheduleSlotSection } from "@/features/discovery/schedule-slot-section";
import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";
import { buildCheckoutHref, syncSessionCart, useIsBelowLgViewport } from "@/lib/cart/session-cart";
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { isBeforeCutoff } from "@/lib/utils/time";

import type { LiveBagItemEntry } from "@/features/discovery/live-order-bag-panel";
import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export type { ScheduleMenuItemView };
export type KitchenScheduleView = ScheduleSlotSummary;

export interface ScheduleCartBuilderProps {
  /** Approved kitchen UUID. */
  kitchenId: string;
  /** Kitchen display name used in bag sidebar and toast feedback. */
  kitchenName: string;
  /** Whether the chef is currently accepting incoming orders. */
  isAcceptingOrders: boolean;
  /** Published schedules with dish items and remaining portions. */
  schedules: readonly KitchenScheduleView[];
  /** Authoritative minimum food subtotal required for checkout. */
  minOrderPaise: number;
  /** Authoritative threshold above which delivery fee becomes ₹0. */
  freeDeliveryThresholdPaise?: number | undefined;
}

interface CartSelectionState {
  readonly scheduleId: string | null;
  readonly quantities: Record<string, number>;
}

type DietaryFilterValue = "all" | DietaryType;

/**
 * Displays published schedules inside a 65/35 desktop split-pane layout with slot tabs,
 * dietary filter pills, sticky glassmorphism Live Order Bag Sidebar, and mobile BottomSheet drawer.
 */
export function ScheduleCartBuilder({
  kitchenId,
  kitchenName,
  isAcceptingOrders,
  schedules,
  minOrderPaise,
  freeDeliveryThresholdPaise = runtimeFallbackDefaults.freeDeliveryThresholdPaise,
}: ScheduleCartBuilderProps) {
  const isBelowLg = useIsBelowLgViewport();
  const [slotTab, setSlotTab] = useState<string>("all");
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilterValue>("all");
  const [selection, setSelection] = useState<CartSelectionState>({
    scheduleId: schedules[0]?.id ?? null,
    quantities: {},
  });

  useEffect(() => {
    if (!selection.scheduleId) return;
    syncSessionCart(kitchenId, selection.scheduleId, selection.quantities);
  }, [kitchenId, selection]);

  function updateQuantity(
    schedule: KitchenScheduleView,
    item: ScheduleMenuItemView,
    delta: number
  ) {
    const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
    setSelection((prev) => {
      const switching = prev.scheduleId !== null && prev.scheduleId !== schedule.id;
      const base = switching ? {} : prev.quantities;
      const currentQty = base[item.menuScheduleItemId] ?? 0;
      const nextQty = Math.min(cap, Math.max(0, currentQty + delta));

      if (switching && delta > 0 && Object.values(prev.quantities).some((q) => q > 0)) {
        toast.info(`Switched cart to ${schedule.mealSlot} slot from ${kitchenName}.`);
      }

      if (nextQty === 0) {
        const rest = { ...base };
        delete rest[item.menuScheduleItemId];
        return { scheduleId: schedule.id, quantities: rest };
      }
      return {
        scheduleId: schedule.id,
        quantities: { ...base, [item.menuScheduleItemId]: nextQty },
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
  const activeSlotDisabled =
    !activeSchedule ||
    !isAcceptingOrders ||
    !isBeforeCutoff(now, new Date(activeSchedule.orderCutoffAt));

  const bagEntries: LiveBagItemEntry[] = [];
  let selectedCount = 0;
  let subtotalPaise = 0;
  if (activeSchedule) {
    for (const item of activeSchedule.items) {
      const qty = selection.quantities[item.menuScheduleItemId] ?? 0;
      if (qty > 0) {
        selectedCount += qty;
        subtotalPaise += item.unitPricePaise * qty;
        bagEntries.push({ item, quantity: qty });
      }
    }
  }

  const canProceed = !activeSlotDisabled && selectedCount > 0 && subtotalPaise >= minOrderPaise;
  const checkoutHref = activeSchedule
    ? buildCheckoutHref(kitchenId, activeSchedule.id, selection.quantities)
    : buildCheckoutHref(kitchenId, "", {});

  const hasNonVegItems = schedules.some((s) => s.items.some((i) => i.dietaryType === "non_veg"));
  const dietaryOptions: ReadonlyArray<{ value: DietaryFilterValue; label: string }> = [
    { value: "all", label: "All" },
    { value: "veg", label: "Pure Veg" },
    { value: "egg", label: "Egg" },
    ...(hasNonVegItems ? [{ value: "non_veg" as const, label: "Non-Veg" }] : []),
  ];

  const visibleSchedules =
    slotTab === "all" ? schedules : schedules.filter((s) => s.id === slotTab);
  const bagProps = {
    kitchenName,
    activeScheduleLabel: activeSchedule
      ? `${activeSchedule.mealSlot.toUpperCase()} · ${formatIstServiceDate(activeSchedule.serviceDate)}`
      : null,
    entries: bagEntries,
    selectedCount,
    subtotalPaise,
    minOrderPaise,
    freeDeliveryThresholdPaise,
    slotDisabled: activeSlotDisabled,
    canProceed,
    checkoutHref,
    onAdjustQuantity: (item: ScheduleMenuItemView, delta: number) => {
      if (activeSchedule) updateQuantity(activeSchedule, item, delta);
    },
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] lg:items-start">
      <div className="min-w-0 space-y-6">
        {!isAcceptingOrders ? (
          <div
            role="status"
            className="border-warning/35 bg-warning-bg text-warning rounded-[var(--card-radius)] border px-4 py-3 text-sm font-medium"
          >
            This kitchen is temporarily paused and not accepting new orders right now.
          </div>
        ) : null}

        <Tabs value={slotTab} onValueChange={setSlotTab} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label="Meal slot filter" className="w-full sm:w-auto">
              <TabsTrigger value="all" className="flex-none">
                All slots
              </TabsTrigger>
              {schedules.map((s) => (
                <TabsTrigger key={s.id} value={s.id} className="flex-none capitalize">
                  {s.mealSlot}
                </TabsTrigger>
              ))}
            </TabsList>

            <div role="group" aria-label="Dietary filter" className="flex flex-wrap gap-2">
              {dietaryOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="md"
                  variant={dietaryFilter === option.value ? "primary" : "outline"}
                  aria-pressed={dietaryFilter === option.value}
                  onClick={() => setDietaryFilter(option.value)}
                  className="rounded-[var(--badge-radius)]"
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <TabsContent value={slotTab} className="mt-5 space-y-6">
            {visibleSchedules.map((schedule) => {
              const isOpen = isBeforeCutoff(now, new Date(schedule.orderCutoffAt));
              return (
                <ScheduleSlotSection
                  key={schedule.id}
                  schedule={schedule}
                  dietaryFilter={dietaryFilter}
                  slotDisabled={!isOpen || !isAcceptingOrders}
                  selectedQuantities={
                    selection.scheduleId === schedule.id ? selection.quantities : null
                  }
                  onResetDietaryFilter={() => setDietaryFilter("all")}
                  onAdjustQuantity={(item, delta) => updateQuantity(schedule, item, delta)}
                />
              );
            })}
          </TabsContent>
        </Tabs>
      </div>

      {!isBelowLg ? (
        <section
          aria-labelledby="live-bag-heading"
          className="border-border bg-surface-raised/85 rounded-[var(--card-radius)] border p-5 shadow-md backdrop-blur-md lg:sticky lg:top-24"
        >
          <LiveOrderBagPanel {...bagProps} />
        </section>
      ) : (
        <ScheduleStickyBar {...bagProps} />
      )}
    </div>
  );
}
