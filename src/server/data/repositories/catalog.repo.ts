// src/server/data/repositories/catalog.repo.ts
// Thin typed repository for kitchen dish definitions and IST date-scoped meal schedules.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";
import { SCHEDULE_WITH_ITEMS_SELECT } from "@/server/data/repositories/catalog.types";

import type { Tables } from "@/server/data/database.types";
import type {
  CreatedScheduleWithItems,
  CreateMenuScheduleInput,
  ScheduleWithItems,
} from "@/server/data/repositories/catalog.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export {
  listKitchenMenuItems,
  upsertMenuItem,
} from "@/server/data/repositories/catalog-items.repo";
export type {
  CreatedScheduleWithItems,
  CreateMenuScheduleInput,
  CreateScheduleItemInput,
  ScheduleItemWithMenuItem,
  ScheduleWithItems,
  UpsertMenuItemInput,
} from "@/server/data/repositories/catalog.types";

/**
 * Lists published meal schedules for `kitchenId`, optionally narrowed to a single IST `serviceDate`.
 */
export async function getPublishedSchedulesByKitchen(
  client: TypedSupabaseClient,
  kitchenId: string,
  serviceDate?: string | undefined
): Promise<Tables<"menu_schedules">[]> {
  let query = client
    .from("menu_schedules")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .eq("status", "published");

  if (serviceDate) {
    query = query.eq("service_date", serviceDate);
  }

  const { data, error } = await query
    .order("service_date", { ascending: true })
    .order("order_cutoff_at", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch published meal schedules.");
  }

  return data ?? [];
}

/**
 * Counts published meal schedules for `kitchenId` without hydrating schedule rows or items.
 */
export async function countPublishedKitchenSchedules(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<number> {
  const { count, error } = await client
    .from("menu_schedules")
    .select("id", { count: "exact", head: true })
    .eq("kitchen_id", kitchenId)
    .eq("status", "published");

  if (error) {
    throw mapPostgresError(error, "Unable to count published meal schedules.");
  }

  return count ?? 0;
}

/**
 * Fetches a single schedule joined with its scheduled portion items and dish definitions.
 */
export async function getScheduleWithItems(
  client: TypedSupabaseClient,
  scheduleId: string
): Promise<ScheduleWithItems | null> {
  const { data, error } = await client
    .from("menu_schedules")
    .select(SCHEDULE_WITH_ITEMS_SELECT)
    .eq("id", scheduleId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch meal schedule details.");
  }

  return data;
}

/**
 * Lists published meal schedules with joined scheduled items and dishes for `kitchenId`.
 */
export async function listPublishedSchedulesWithItemsByKitchen(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<ScheduleWithItems[]> {
  const { data, error } = await client
    .from("menu_schedules")
    .select(SCHEDULE_WITH_ITEMS_SELECT)
    .eq("kitchen_id", kitchenId)
    .eq("status", "published")
    .order("service_date", { ascending: true })
    .order("order_cutoff_at", { ascending: true });
  if (error) throw mapPostgresError(error, "Unable to fetch kitchen menu schedules.");
  return data ?? [];
}

/**
 * Inserts a meal schedule header along with its allocated menu_schedule_items.
 */
export async function createMenuScheduleWithItems(
  client: TypedSupabaseClient,
  input: CreateMenuScheduleInput
): Promise<CreatedScheduleWithItems> {
  const { data: schedule, error: schedError } = await client
    .from("menu_schedules")
    .insert({
      kitchen_id: input.kitchenId,
      service_date: input.serviceDate,
      meal_slot: input.mealSlot,
      order_cutoff_at: input.orderCutoffAt,
      delivery_window_start: input.deliveryWindowStart,
      delivery_window_end: input.deliveryWindowEnd,
      ...(input.status !== undefined ? { status: input.status } : {}),
    })
    .select("*")
    .single();
  if (schedError) throw mapPostgresError(schedError, "Unable to create meal schedule.");
  if (input.items.length === 0) return { schedule, items: [] };

  const { data: items, error: itemsError } = await client
    .from("menu_schedule_items")
    .insert(
      input.items.map((item) => ({
        schedule_id: schedule.id,
        menu_item_id: item.menuItemId,
        total_portions: item.totalPortions,
        max_per_order: item.maxPerOrder,
        ...(item.overridePricePaise !== undefined
          ? { override_price_paise: item.overridePricePaise }
          : {}),
      }))
    )
    .select("*");

  if (itemsError) {
    throw mapPostgresError(itemsError, "Unable to attach scheduled menu items.");
  }

  return { schedule, items: items ?? [] };
}
