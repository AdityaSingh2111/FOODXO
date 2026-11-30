// src/features/discovery/schedule-cart-builder.tsx
// Desktop split-pane (65/35) storefront and mobile slide-up drawer portion cart builder.
"use client";

import { ShoppingBag } from "lucide-react";
import { useState } from "react";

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
import {
  buildScheduleMetadata,
  formatScheduleLabel,
} from "@/features/discovery/schedule-cart-helpers";
import { ScheduleSlotSection } from "@/features/discovery/schedule-slot-section";
import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";
import { useApplyReorderIntent } from "@/features/discovery/use-apply-reorder-intent";
import {
  buildCheckoutHref,
  syncSessionCart,
  useIsBelowLgViewport,
  useSessionCartSummary,
} from "@/lib/cart/session-cart";
import { isBeforeCutoff } from "@/lib/utils/time";

import type { LiveBagItemEntry } from "@/features/discovery/live-order-bag-panel";
import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export type { ScheduleMenuItemView };
export type KitchenScheduleView = ScheduleSlotSummary;

export interface ScheduleCartBuilderProps {
  kitchenId: string;
  kitchenSlug?: string | undefined;
  kitchenName: string;
  isAcceptingOrders: boolean;
  schedules: readonly KitchenScheduleView[];
  minOrderPaise: number;
  freeDeliveryThresholdPaise?: number | undefined;
}

type DietaryFilterValue = "all" | DietaryType;

/**
 * Displays published schedules inside a 65/35 desktop split-pane layout with slot tabs,
 * dietary filter pills, sticky Live Order Bag Sidebar, and mobile BottomSheet drawer.
 */
export function ScheduleCartBuilder({
  kitchenId,
  kitchenSlug,
  kitchenName,
  isAcceptingOrders,
  schedules,
  minOrderPaise,
  freeDeliveryThresholdPaise = runtimeFallbackDefaults.freeDeliveryThresholdPaise,
}: ScheduleCartBuilderProps) {
  const isBelowLg = useIsBelowLgViewport();
  const sessionCart = useSessionCartSummary();
  const [slotTab, setSlotTab] = useState<string>("all");
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilterValue>("all");
  const [preferredScheduleId, setPreferredScheduleId] = useState<string | null>(
    schedules[0]?.id ?? null
  );

  const hasSyncedKitchenCart =
    sessionCart.kitchenId === kitchenId &&
    sessionCart.itemCount > 0 &&
    schedules.some((entry) => entry.id === sessionCart.scheduleId);

  const activeScheduleId = hasSyncedKitchenCart ? sessionCart.scheduleId : preferredScheduleId;
  const selectedQuantities: Record<string, number> = {};
  if (hasSyncedKitchenCart) {
    for (const entry of sessionCart.items) {
      selectedQuantities[entry.menuScheduleItemId] = entry.quantity;
    }
  }

  useApplyReorderIntent({
    kitchenSlug,
    isAcceptingOrders,
    schedules,
    onApplySelection: (scheduleId, quantities) => {
      const target = schedules.find((entry) => entry.id === scheduleId);
      setPreferredScheduleId(scheduleId);
      if (target) {
        syncSessionCart(
          kitchenId,
          scheduleId,
          quantities,
          buildScheduleMetadata(kitchenName, kitchenSlug, target)
        );
      }
    },
  });

  function updateQuantity(
    schedule: KitchenScheduleView,
    item: ScheduleMenuItemView,
    delta: number
  ) {
    const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
    const switching = activeScheduleId !== null && activeScheduleId !== schedule.id;
    const base = switching ? {} : selectedQuantities;
    const currentQty = base[item.menuScheduleItemId] ?? 0;
    const nextQty = Math.min(cap, Math.max(0, currentQty + delta));

    if (switching && delta > 0 && Object.values(selectedQuantities).some((q) => q > 0)) {
      toast.info(`Switched cart to ${schedule.mealSlot} slot from ${kitchenName}.`);
    }

    const nextQuantities = { ...base };
    if (nextQty === 0) {
      delete nextQuantities[item.menuScheduleItemId];
    } else {
      nextQuantities[item.menuScheduleItemId] = nextQty;
    }

    setPreferredScheduleId(schedule.id);
    syncSessionCart(
      kitchenId,
      schedule.id,
      nextQuantities,
      buildScheduleMetadata(kitchenName, kitchenSlug, schedule)
    );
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
  const activeSchedule = schedules.find((entry) => entry.id === activeScheduleId) ?? null;
  const activeSlotDisabled =
    !activeSchedule ||
    !isAcceptingOrders ||
    !isBeforeCutoff(now, new Date(activeSchedule.orderCutoffAt));

  const bagEntries: LiveBagItemEntry[] = [];
  let selectedCount = 0;
  let subtotalPaise = 0;
  for (const item of activeSchedule?.items ?? []) {
    const qty = selectedQuantities[item.menuScheduleItemId] ?? 0;
    if (qty > 0) {
      selectedCount += qty;
      subtotalPaise += item.unitPricePaise * qty;
      bagEntries.push({ item, quantity: qty });
    }
  }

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
    activeScheduleLabel: activeSchedule ? formatScheduleLabel(activeSchedule) : null,
    entries: bagEntries,
    selectedCount,
    subtotalPaise,
    minOrderPaise,
    freeDeliveryThresholdPaise,
    slotDisabled: activeSlotDisabled,
    canProceed: !activeSlotDisabled && selectedCount > 0 && subtotalPaise >= minOrderPaise,
    checkoutHref: activeSchedule
      ? buildCheckoutHref(kitchenId, activeSchedule.id, selectedQuantities)
      : buildCheckoutHref(kitchenId, "", {}),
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
                  selectedQuantities={activeScheduleId === schedule.id ? selectedQuantities : null}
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
