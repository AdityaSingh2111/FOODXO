// src/features/discovery/kitchen-schedule-mapper.ts
// Maps published kitchen schedule records into client-safe KitchenScheduleView models.
import { DIETARY_TYPES } from "@/lib/validation";

import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface RawScheduleMenuItemRecord {
  readonly id: string;
  readonly menu_item_id: string;
  readonly override_price_paise: number | null;
  readonly total_portions: number;
  readonly reserved_portions: number;
  readonly sold_portions: number;
  readonly max_per_order: number;
  readonly menu_items: {
    readonly name: string;
    readonly description: string;
    readonly portion_description: string;
    readonly dietary_type: string;
    readonly allergen_tags: readonly string[];
    readonly base_price_paise: number;
    readonly packaging_fee_paise: number;
    readonly photo_url: string | null;
    readonly category: string;
    readonly is_active: boolean;
  } | null;
}

export interface RawScheduleRecord {
  readonly id: string;
  readonly service_date: string;
  readonly meal_slot: string;
  readonly order_cutoff_at: string;
  readonly delivery_window_start: string;
  readonly delivery_window_end: string;
  readonly menu_schedule_items: readonly RawScheduleMenuItemRecord[];
}

function normalizeDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

/**
 * Converts server schedule rows with joined menu items into active storefront view objects.
 */
export function mapKitchenSchedulesToView(
  schedulesRaw: readonly RawScheduleRecord[]
): KitchenScheduleView[] {
  return schedulesRaw.map((schedule) => ({
    id: schedule.id,
    serviceDate: schedule.service_date,
    mealSlot: schedule.meal_slot,
    orderCutoffAt: schedule.order_cutoff_at,
    deliveryWindowStart: schedule.delivery_window_start,
    deliveryWindowEnd: schedule.delivery_window_end,
    items: schedule.menu_schedule_items
      .filter((item) => item.menu_items && item.menu_items.is_active)
      .map((item) => {
        const dish = item.menu_items;
        return {
          menuScheduleItemId: item.id,
          menuItemId: item.menu_item_id,
          name: dish?.name ?? "Meal item",
          description: dish?.description ?? "",
          portionDescription: dish?.portion_description ?? "1 portion",
          dietaryType: normalizeDietaryType(dish?.dietary_type ?? "veg"),
          allergenTags: [...(dish?.allergen_tags ?? [])],
          unitPricePaise: item.override_price_paise ?? dish?.base_price_paise ?? 0,
          packagingFeePaise: dish?.packaging_fee_paise ?? 0,
          remainingPortions: Math.max(
            0,
            item.total_portions - item.reserved_portions - item.sold_portions
          ),
          maxPerOrder: item.max_per_order,
          imageUrl: dish?.photo_url ?? null,
          photoUrl: dish?.photo_url ?? null,
          category: dish?.category ?? schedule.meal_slot,
        };
      }),
  }));
}
