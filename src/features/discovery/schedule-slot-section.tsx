// src/features/discovery/schedule-slot-section.tsx
// Renders one published meal schedule slot with IST cut-off countdown, dietary filtering, and dish grid.
"use client";

import { CutoffCountdownBanner } from "@/components/patterns";
import { Button } from "@/components/ui";
import { formatScheduleLabel } from "@/features/discovery/schedule-cart-helpers";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { formatIstServiceDate, formatIstTimeRange } from "@/lib/utils/ist-format";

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
  /** Currently active dietary filter (`"all"` shows all items). */
  readonly dietaryFilter: "all" | DietaryType;
  /** True when the slot cutoff has passed or kitchen is paused. */
  readonly slotDisabled: boolean;
  /** Selected quantities for items belonging to this schedule. */
  readonly selectedQuantities: Readonly<Record<string, number>> | null;
  /** Resets active dietary filter to `"all"`. */
  readonly onResetDietaryFilter: () => void;
  /** Adjusts dish quantity by +1 or -1. */
  readonly onAdjustQuantity: (item: ScheduleMenuItemView, delta: number) => void;
}

/**
 * Displays a single meal schedule header, live IST cut-off banner, and filtered `ScheduleDishCard` grid.
 */
export function ScheduleSlotSection({
  schedule,
  dietaryFilter,
  slotDisabled,
  selectedQuantities,
  onResetDietaryFilter,
  onAdjustQuantity,
}: ScheduleSlotSectionProps) {
  const scheduleLabel = formatScheduleLabel(schedule);
  const calendarDate = formatIstServiceDate(schedule.serviceDate);
  const showCalendarDate = !scheduleLabel.startsWith(calendarDate);
  const filteredItems =
    dietaryFilter === "all"
      ? schedule.items
      : schedule.items.filter((item) => item.dietaryType === dietaryFilter);

  return (
    <section aria-labelledby={`schedule-heading-${schedule.id}`} className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id={`schedule-heading-${schedule.id}`}
            className="font-display text-text-primary text-lg font-semibold sm:text-xl"
          >
            {scheduleLabel}
          </h2>
          <span className="text-text-secondary text-sm">
            {showCalendarDate ? `${calendarDate} · ` : ""}
            Delivery: {formatIstTimeRange(schedule.deliveryWindowStart, schedule.deliveryWindowEnd)}
          </span>
        </div>
        <CutoffCountdownBanner cutoffAt={schedule.orderCutoffAt} slotLabel={scheduleLabel} />
      </div>

      {filteredItems.length === 0 ? (
        <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-6 text-center">
          <p className="text-text-secondary text-sm">
            No dishes match the selected dietary filter in this slot.
          </p>
          <Button type="button" variant="outline" size="md" onClick={onResetDietaryFilter}>
            Show all dishes
          </Button>
        </div>
      ) : (
        <div className="divide-border-subtle divide-y lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
          {filteredItems.map((item) => (
            <ScheduleDishCard
              key={item.menuScheduleItemId}
              item={item}
              mealSlot={schedule.mealSlot}
              quantity={selectedQuantities?.[item.menuScheduleItemId] ?? 0}
              slotDisabled={slotDisabled}
              onAdjustQuantity={(delta) => onAdjustQuantity(item, delta)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
