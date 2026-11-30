// src/features/discovery/schedule-cart-helpers.ts
// Pure schedule label, unique slot grouping, dietary options, and session cart metadata builders.
import { formatIstServiceDate } from "@/lib/utils/ist-format";
import { getIstDateString } from "@/lib/utils/time";

import type { ScheduleSlotSummary } from "@/features/discovery/schedule-slot-section";
import type { SessionCartItemMetadata, SessionCartMetadata } from "@/lib/cart/session-cart";
import type { DietaryType } from "@/lib/validation/catalog.schema";

const MEAL_SLOT_ORDER = ["breakfast", "lunch", "snacks", "dinner"] as const;
const MS_PER_DAY = 86_400_000;

export type DietaryFilterValue = "all" | DietaryType;

function normalizeMealSlot(mealSlot: string): string {
  return mealSlot.trim().toLowerCase();
}

function titleCaseSlot(mealSlot: string): string {
  const normalized = normalizeMealSlot(mealSlot);
  if (!normalized) {
    return "Meal";
  }
  return `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
}

/**
 * Returns deduplicated normalized `mealSlot` identifiers sorted in canonical daily meal order.
 */
export function getUniqueMealSlots(schedules: readonly ScheduleSlotSummary[]): string[] {
  const seen = new Set<string>();
  for (const schedule of schedules) {
    const normalized = normalizeMealSlot(schedule.mealSlot);
    if (normalized) {
      seen.add(normalized);
    }
  }
  return [...seen].sort((a, b) => {
    const idxA = MEAL_SLOT_ORDER.indexOf(a as (typeof MEAL_SLOT_ORDER)[number]);
    const idxB = MEAL_SLOT_ORDER.indexOf(b as (typeof MEAL_SLOT_ORDER)[number]);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Filters published schedule rows by `"all"` or a deduplicated `mealSlot` identifier.
 */
export function filterSchedulesBySlot(
  schedules: readonly ScheduleSlotSummary[],
  slotTab: string
): readonly ScheduleSlotSummary[] {
  if (slotTab === "all") {
    return schedules;
  }
  return schedules.filter((schedule) => normalizeMealSlot(schedule.mealSlot) === slotTab);
}

/**
 * Formats an IST `YYYY-MM-DD` service date as `"Today"`, `"Tomorrow"`, or a short weekday/date.
 */
export function formatServiceDayLabel(serviceDate: string, now: Date = new Date()): string {
  const todayIst = getIstDateString(now);
  if (serviceDate === todayIst) {
    return "Today";
  }
  const tomorrowIst = getIstDateString(new Date(now.getTime() + MS_PER_DAY));
  if (serviceDate === tomorrowIst) {
    return "Tomorrow";
  }
  return formatIstServiceDate(serviceDate);
}

/**
 * Formats a schedule's service day and meal slot into a clear heading (e.g. `"Today · Lunch"`).
 */
export function formatScheduleLabel(
  schedule: Pick<ScheduleSlotSummary, "serviceDate" | "mealSlot">,
  now: Date = new Date()
): string {
  return `${formatServiceDayLabel(schedule.serviceDate, now)} · ${titleCaseSlot(schedule.mealSlot)}`;
}

/**
 * Builds dietary filter button descriptors, omitting `"Non-Veg"` when no schedule contains it.
 */
export function buildDietaryFilterOptions(
  schedules: readonly ScheduleSlotSummary[]
): ReadonlyArray<{ readonly value: DietaryFilterValue; readonly label: string }> {
  const hasNonVegItems = schedules.some((s) => s.items.some((i) => i.dietaryType === "non_veg"));
  return [
    { value: "all", label: "All" },
    { value: "veg", label: "Pure Veg" },
    { value: "egg", label: "Egg" },
    ...(hasNonVegItems ? [{ value: "non_veg" as const, label: "Non-Veg" }] : []),
  ];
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
