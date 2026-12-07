// src/features/discovery/schedule-slot-section.tsx
// Renders one published meal schedule slot with compact inline IST countdown, dietary filter, and single-column dish list.
"use client";

import { Clock, Lock } from "lucide-react";

import { Button } from "@/components/ui";
import { formatScheduleLabel } from "@/features/discovery/schedule-cart-helpers";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { SlotCountdownText } from "@/features/discovery/slot-countdown-badge";
import { cn } from "@/lib/utils/cn";
import { formatIstTimeRange } from "@/lib/utils/ist-format";
import { isBeforeCutoff, minutesUntil } from "@/lib/utils/time";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface ScheduleSlotSummary {
  readonly id: string;
  readonly serviceDate: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
  readonly items: readonly ScheduleMenuItemView[];
}

export interface ScheduleSlotSectionProps {
  /** Schedule entry rendered in this section. */
  readonly schedule: ScheduleSlotSummary;
  /** Kitchen display name forwarded to dish alt-text helpers. */
  readonly kitchenName?: string | undefined;
  /** Currently active multi-select dietary filters (empty shows all items). */
  readonly selectedDietaryTypes: readonly DietaryType[];
  /** True when global Veg Mode locks dishes strictly to vegetarian items. */
  readonly vegOnly?: boolean | undefined;
  /** True when the slot cutoff has passed or kitchen is paused. */
  readonly slotDisabled: boolean;
  /** Selected quantities for items belonging to this schedule. */
  readonly selectedQuantities: Readonly<Record<string, number>> | null;
  /** Clears active local dietary chip selection. */
  readonly onResetDietaryFilter: () => void;
  /** Adjusts dish quantity by +1 or -1. */
  readonly onAdjustQuantity: (item: ScheduleMenuItemView, delta: number) => void;
  /** Optional hoisted dish-detail modal trigger shared across the storefront. */
  readonly onInspectDish?:
    ((item: ScheduleMenuItemView, resolvedPhotoUrl: string) => void) | undefined;
}

/**
 * Displays a single meal schedule header with compact inline cut-off countdown strip and a clean
 * single-column `ScheduleDishCard` list.
 */
export function ScheduleSlotSection({
  schedule,
  kitchenName,
  selectedDietaryTypes,
  vegOnly = false,
  slotDisabled,
  selectedQuantities,
  onResetDietaryFilter,
  onAdjustQuantity,
  onInspectDish,
}: ScheduleSlotSectionProps) {
  const scheduleLabel = formatScheduleLabel(schedule);
  const deliveryWindow = formatIstTimeRange(
    schedule.deliveryWindowStart,
    schedule.deliveryWindowEnd
  );
  const parsedCutoff = new Date(schedule.orderCutoffAt);
  const cutoffOpen =
    !Number.isNaN(parsedCutoff.getTime()) && isBeforeCutoff(new Date(), parsedCutoff);
  const urgent = cutoffOpen && minutesUntil(new Date(), parsedCutoff) <= 60;
  const effectiveDietary = vegOnly ? (["veg"] as const) : selectedDietaryTypes;
  const filteredItems =
    effectiveDietary.length === 0
      ? schedule.items
      : schedule.items.filter((item) => effectiveDietary.includes(item.dietaryType));

  return (
    <section aria-labelledby={`schedule-heading-${schedule.id}`} className="space-y-2.5">
      <div className="border-border-subtle space-y-1.5 border-b pb-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id={`schedule-heading-${schedule.id}`}
            className="font-display text-text-primary text-lg font-bold"
          >
            {scheduleLabel}
          </h2>
          <span className="text-text-secondary text-xs font-medium">{deliveryWindow}</span>
        </div>

        <div
          role="status"
          aria-live="polite"
          className={cn(
            "tabular-nums-currency inline-flex items-center gap-1.5 rounded-[var(--badge-radius)] px-2.5 py-1 text-xs font-semibold",
            !cutoffOpen
              ? "bg-surface-muted text-text-secondary"
              : urgent
                ? "bg-warning-bg text-warning"
                : "bg-success-bg text-success"
          )}
        >
          {cutoffOpen ? (
            <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          ) : (
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          )}
          <span suppressHydrationWarning>
            {cutoffOpen ? (
              <SlotCountdownText mealSlot={schedule.mealSlot} cutoffAt={schedule.orderCutoffAt} />
            ) : (
              "Orders closed for this slot"
            )}
          </span>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="bg-surface ring-border-subtle/60 space-y-3 rounded-[var(--card-radius)] p-6 text-center shadow-[var(--shadow-sm)] ring-1">
          <p className="text-text-secondary text-sm">
            {vegOnly
              ? "No Pure Veg dishes available in this slot."
              : "No dishes match the selected dietary filter in this slot."}
          </p>
          {!vegOnly ? (
            <Button type="button" variant="outline" size="md" onClick={onResetDietaryFilter}>
              Show all dishes
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="divide-border-subtle grid grid-cols-1 divide-y">
          {filteredItems.map((item) => (
            <ScheduleDishCard
              key={item.menuScheduleItemId}
              item={item}
              mealSlot={schedule.mealSlot}
              kitchenName={kitchenName}
              quantity={selectedQuantities?.[item.menuScheduleItemId] ?? 0}
              slotDisabled={slotDisabled}
              onAdjustQuantity={(delta) => onAdjustQuantity(item, delta)}
              onInspectDish={onInspectDish}
            />
          ))}
        </div>
      )}
    </section>
  );
}
