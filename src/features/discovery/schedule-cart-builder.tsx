// src/features/discovery/schedule-cart-builder.tsx
// Desktop split-pane (65/35) storefront and mobile slide-up drawer portion cart builder.
"use client";

import { ShoppingBag } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { EmptyState, Tabs, TabsContent, toast } from "@/components/ui";
import { runtimeFallbackDefaults } from "@/config/defaults";
import { LiveOrderBagPanel } from "@/features/discovery/live-order-bag-panel";
import {
  buildScheduleMetadata,
  filterSchedulesBySlot,
  formatScheduleLabel,
  getAvailableDietaryTypes,
  getSlotDishCounts,
  getUniqueMealSlots,
} from "@/features/discovery/schedule-cart-helpers";
import {
  buildBagPanelProps,
  computeNextCartQuantities,
  resolveActiveKitchenCartState,
} from "@/features/discovery/schedule-cart-state";
import { ScheduleSlotSection } from "@/features/discovery/schedule-slot-section";
import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";
import { StorefrontMenuFilters } from "@/features/discovery/storefront-menu-filters";
import { useApplyReorderIntent } from "@/features/discovery/use-apply-reorder-intent";
import {
  buildCheckoutHref,
  syncSessionCart,
  useIsBelowLgViewport,
  useSessionCartSummary,
} from "@/lib/cart/session-cart";
import { isBeforeCutoff } from "@/lib/utils/time";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { DietaryType } from "@/lib/validation/catalog.schema";

const DishDetailSheet = dynamic(
  () => import("@/features/discovery/dish-detail-sheet").then((mod) => mod.DishDetailSheet),
  { ssr: false, loading: () => null }
);

export type { ScheduleMenuItemView };
export type KitchenScheduleView = ScheduleSlotSummary;

export interface ScheduleCartBuilderProps {
  kitchenId: string;
  kitchenSlug?: string | undefined;
  kitchenName: string;
  isAcceptingOrders: boolean;
  isPureVegKitchen?: boolean | undefined;
  globalVegMode?: boolean | undefined;
  schedules: readonly KitchenScheduleView[];
  minOrderPaise: number;
  freeDeliveryThresholdPaise?: number | undefined;
}

/**
 * Displays published schedules inside a 65/35 desktop split-pane layout with two-row slot &
 * FSSAI-badged dietary filters, sticky Live Order Bag Sidebar, and mobile BottomSheet drawer.
 */
export function ScheduleCartBuilder({
  kitchenId,
  kitchenSlug,
  kitchenName,
  isAcceptingOrders,
  isPureVegKitchen = false,
  globalVegMode = false,
  schedules,
  minOrderPaise,
  freeDeliveryThresholdPaise = runtimeFallbackDefaults.freeDeliveryThresholdPaise,
}: ScheduleCartBuilderProps) {
  const isBelowLg = useIsBelowLgViewport();
  const sessionCart = useSessionCartSummary();
  const [slotTab, setSlotTab] = useState<string>("all");
  const [selectedDietaryTypes, setSelectedDietaryTypes] = useState<readonly DietaryType[]>([]);
  const [preferredScheduleId, setPreferredScheduleId] = useState<string | null>(
    schedules[0]?.id ?? null
  );
  const [inspectedDish, setInspectedDish] = useState<{
    readonly schedule: KitchenScheduleView;
    readonly item: ScheduleMenuItemView;
    readonly resolvedPhotoUrl: string;
    readonly slotDisabled: boolean;
  } | null>(null);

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

  function handleToggleDietary(dietaryType: DietaryType) {
    if (globalVegMode) return;
    setSelectedDietaryTypes((prev) =>
      prev.includes(dietaryType)
        ? prev.filter((entry) => entry !== dietaryType)
        : [...prev, dietaryType]
    );
  }

  if (schedules.length === 0) {
    return (
      <section aria-label="Daily meal menu">
        <h2 className="sr-only">Daily meal menu</h2>
        <EmptyState
          icon={<ShoppingBag className="size-5" />}
          title="Menu opens soon"
          description="Today's menu isn't live yet. Check back before the next meal slot."
        />
      </section>
    );
  }

  const now = new Date();
  const activeSchedule = schedules.find((entry) => entry.id === activeScheduleId) ?? null;
  const activeSlotDisabled =
    !activeSchedule ||
    !isAcceptingOrders ||
    !isBeforeCutoff(now, new Date(activeSchedule.orderCutoffAt));

  const availableDietaryTypes = isPureVegKitchen
    ? (["veg"] as const)
    : getAvailableDietaryTypes(schedules);
  const uniqueSlots = getUniqueMealSlots(schedules);
  const slotDishCounts = getSlotDishCounts(schedules, Boolean(globalVegMode));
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
          <StorefrontMenuFilters
            uniqueSlots={uniqueSlots}
            slotDishCounts={slotDishCounts}
            availableDietaryTypes={availableDietaryTypes}
            selectedDietaryTypes={selectedDietaryTypes}
            vegOnly={Boolean(globalVegMode)}
            onToggleDietary={handleToggleDietary}
          />

          {["all", ...uniqueSlots].map((tabValue) => (
            <TabsContent
              key={tabValue}
              value={tabValue}
              className="mt-3 space-y-4 sm:mt-5 sm:space-y-6"
            >
              {tabValue === effectiveSlotTab
                ? visibleSchedules.map((schedule) => {
                    const isOpen = isBeforeCutoff(now, new Date(schedule.orderCutoffAt));
                    return (
                      <ScheduleSlotSection
                        key={schedule.id}
                        schedule={schedule}
                        kitchenName={kitchenName}
                        selectedDietaryTypes={selectedDietaryTypes}
                        vegOnly={Boolean(globalVegMode)}
                        slotDisabled={!isOpen || !isAcceptingOrders}
                        selectedQuantities={
                          activeScheduleId === schedule.id ? selectedQuantities : null
                        }
                        onResetDietaryFilter={() => setSelectedDietaryTypes([])}
                        onAdjustQuantity={(item, delta) => updateQuantity(schedule, item, delta)}
                        onInspectDish={(item, resolvedPhotoUrl) =>
                          setInspectedDish({
                            schedule,
                            item,
                            resolvedPhotoUrl,
                            slotDisabled: !isOpen || !isAcceptingOrders,
                          })
                        }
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
          className="bg-surface ring-border-subtle/60 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 lg:sticky lg:top-24"
        >
          <LiveOrderBagPanel {...bagProps} />
        </section>
      ) : (
        <ScheduleStickyBar {...bagProps} />
      )}

      {inspectedDish ? (
        <DishDetailSheet
          item={inspectedDish.item}
          resolvedPhotoUrl={inspectedDish.resolvedPhotoUrl}
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setInspectedDish(null);
            }
          }}
          quantity={
            activeScheduleId === inspectedDish.schedule.id
              ? (selectedQuantities[inspectedDish.item.menuScheduleItemId] ?? 0)
              : 0
          }
          slotDisabled={inspectedDish.slotDisabled}
          onAdjustQuantity={(delta) =>
            updateQuantity(inspectedDish.schedule, inspectedDish.item, delta)
          }
        />
      ) : null}
    </div>
  );
}
