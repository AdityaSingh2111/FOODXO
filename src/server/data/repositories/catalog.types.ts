// src/server/data/repositories/catalog.types.ts
// Shared TypeScript interfaces and column projections for catalog repository queries.
import "server-only";

import type { Tables } from "@/server/data/database.types";

export interface UpsertMenuItemInput {
  readonly id?: string | undefined;
  readonly kitchenId: string;
  readonly name: string;
  readonly description: string;
  readonly portionDescription: string;
  readonly category: string;
  readonly dietaryType: string;
  readonly allergenTags: readonly string[];
  readonly basePricePaise: number;
  readonly packagingFeePaise: number;
  readonly photoUrl?: string | null | undefined;
  readonly isActive?: boolean | undefined;
}

export interface CreateScheduleItemInput {
  readonly menuItemId: string;
  readonly totalPortions: number;
  readonly maxPerOrder: number;
  readonly overridePricePaise?: number | undefined;
}

export interface CreateMenuScheduleInput {
  readonly kitchenId: string;
  readonly serviceDate: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
  readonly deliveryWindowStart: string;
  readonly deliveryWindowEnd: string;
  readonly status?: "draft" | "published" | undefined;
  readonly items: readonly CreateScheduleItemInput[];
}

export type ScheduleItemWithMenuItem = Tables<"menu_schedule_items"> & {
  readonly menu_items: Tables<"menu_items"> | null;
};

export type ScheduleWithItems = Tables<"menu_schedules"> & {
  readonly menu_schedule_items: readonly ScheduleItemWithMenuItem[];
};

export interface CreatedScheduleWithItems {
  readonly schedule: Tables<"menu_schedules">;
  readonly items: Tables<"menu_schedule_items">[];
}

export const SCHEDULE_WITH_ITEMS_SELECT =
  "id, kitchen_id, service_date, meal_slot, order_cutoff_at, delivery_window_start, delivery_window_end, status, created_at, updated_at, menu_schedule_items(id, schedule_id, menu_item_id, total_portions, reserved_portions, sold_portions, max_per_order, override_price_paise, created_at, updated_at, menu_items(id, kitchen_id, name, description, portion_description, category, dietary_type, allergen_tags, base_price_paise, packaging_fee_paise, photo_url, is_active, created_at, updated_at))";
