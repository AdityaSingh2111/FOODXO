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
  buildDietaryFilterOptions,
  buildScheduleMetadata,
  filterSchedulesBySlot,
  formatScheduleLabel,
  getUniqueMealSlots,
} from "@/features/discovery/schedule-cart-helpers";
import {
  buildBagPanelProps,
  computeNextCartQuantities,
  resolveActiveKitchenCartState,
} from "@/features/discovery/schedule-cart-state";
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

import type { DietaryFilterValue } from "@/features/discovery/schedule-cart-helpers";
import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";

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

/**
 * Displays published schedules inside a 65/35 desktop split-pane layout with unique meal-slot
 * tabs, dietary filter pills, sticky Live Order Bag Sidebar, and mobile BottomSheet drawer.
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

  const { activeScheduleId, selectedQuantities } = resolveActiveKitchenCartState(
    sessionCart,
    kitchenId,
    schedules,
    preferredScheduleId
  );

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
    const { nextQuantities, switchedSlot } = computeNextCartQuantities(
      selectedQuantities,
      activeScheduleId,
      schedule.id,
      item,
      delta
    );
    if (switchedSlot) {
      toast.info(`Switched cart to ${formatScheduleLabel(schedule)} from ${kitchenName}.`);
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
        title="Menu opens soon"
        description="Today's menu isn't live yet. Check back before the next meal slot."
      />
    );
  }

  const now = new Date();
  const activeSchedule = schedules.find((entry) => entry.id === activeScheduleId) ?? null;
  const activeSlotDisabled =
    !activeSchedule ||
    !isAcceptingOrders ||
    !isBeforeCutoff(now, new Date(activeSchedule.orderCutoffAt));

  const dietaryOptions = buildDietaryFilterOptions(schedules);
  const uniqueSlots = getUniqueMealSlots(schedules);
  const effectiveSlotTab = slotTab === "all" || uniqueSlots.includes(slotTab) ? slotTab : "all";
  const visibleSchedules = filterSchedulesBySlot(schedules, effectiveSlotTab);

  const bagProps = buildBagPanelProps({
    kitchenId,
    kitchenName,
    activeSchedule,
    selectedQuantities,
    minOrderPaise,
    freeDeliveryThresholdPaise,
    slotDisabled: activeSlotDisabled,
    checkoutHref: activeSchedule
      ? buildCheckoutHref(kitchenId, activeSchedule.id, selectedQuantities)
      : buildCheckoutHref(kitchenId, "", {}),
    onAdjustQuantity: (item, delta) => {
      if (activeSchedule) updateQuantity(activeSchedule, item, delta);
    },
  });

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

        <Tabs value={effectiveSlotTab} onValueChange={setSlotTab} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label="Meal slot filter" className="w-full sm:w-auto">
              <TabsTrigger value="all" className="flex-none">
                All
              </TabsTrigger>
              {uniqueSlots.map((slot) => (
                <TabsTrigger key={slot} value={slot} className="flex-none capitalize">
                  {slot}
                </TabsTrigger>
              ))}
            </TabsList>

            <div role="group" aria-label="Dietary filter" className="flex flex-wrap gap-2">
              {dietaryOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="md"
                  preventDoubleClick={false}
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

          {["all", ...uniqueSlots].map((tabValue) => (
            <TabsContent key={tabValue} value={tabValue} className="mt-5 space-y-6">
              {tabValue === effectiveSlotTab
                ? visibleSchedules.map((schedule) => {
                    const isOpen = isBeforeCutoff(now, new Date(schedule.orderCutoffAt));
                    return (
                      <ScheduleSlotSection
                        key={schedule.id}
                        schedule={schedule}
                        dietaryFilter={dietaryFilter}
                        slotDisabled={!isOpen || !isAcceptingOrders}
                        selectedQuantities={
                          activeScheduleId === schedule.id ? selectedQuantities : null
                        }
                        onResetDietaryFilter={() => setDietaryFilter("all")}
                        onAdjustQuantity={(item, delta) => updateQuantity(schedule, item, delta)}
                      />
                    );
                  })
                : null}
            </TabsContent>
          ))}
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
