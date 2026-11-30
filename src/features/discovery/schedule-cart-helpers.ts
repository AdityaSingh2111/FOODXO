// src/features/discovery/schedule-cart-helpers.ts
// Pure schedule label and session cart metadata builders for ScheduleCartBuilder.
import { formatIstServiceDate } from "@/lib/utils/ist-format";

import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { SessionCartItemMetadata, SessionCartMetadata } from "@/lib/cart/session-cart";

/**
 * Formats a meal slot and IST service date into a concise bag header subtitle.
 */
export function formatScheduleLabel(schedule: ScheduleSlotSummary): string {
  const slot = schedule.mealSlot.charAt(0).toUpperCase() + schedule.mealSlot.slice(1);
  return `${slot} · ${formatIstServiceDate(schedule.serviceDate)}`;
}

/**
 * Builds lightweight display metadata persisted in sessionStorage for the GlobalCartDrawer.
 */
export function buildScheduleMetadata(
  kitchenName: string,
  kitchenSlug: string | undefined,
  schedule: ScheduleSlotSummary
): SessionCartMetadata {
  const itemsById: Record<string, SessionCartItemMetadata> = {};
  for (const item of schedule.items) {
    itemsById[item.menuScheduleItemId] = {
      name: item.name,
      unitPricePaise: item.unitPricePaise,
      dietaryType: item.dietaryType,
      maxAllowed: Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder)),
    };
  }
  return {
    kitchenName,
    kitchenSlug,
    scheduleLabel: formatScheduleLabel(schedule),
    itemsById,
  };
}
