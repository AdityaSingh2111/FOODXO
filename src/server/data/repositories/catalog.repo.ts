// src/server/data/repositories/catalog.repo.ts
// Thin typed repository for kitchen dish definitions and IST date-scoped meal schedules.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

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

/**
 * Lists dish definitions belonging to `kitchenId`, filtering to active dishes by default.
 */
export async function listKitchenMenuItems(
  client: TypedSupabaseClient,
  kitchenId: string,
  includeInactive = false
): Promise<Tables<"menu_items">[]> {
  let query = client.from("menu_items").select("*").eq("kitchen_id", kitchenId);

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to list kitchen menu items.");
  }

  return data ?? [];
}

/**
 * Creates a new dish or updates an existing dish scoped to `kitchenId`.
 */
export async function upsertMenuItem(
  client: TypedSupabaseClient,
  input: UpsertMenuItemInput
): Promise<Tables<"menu_items">> {
  if (input.id) {
    const { data, error } = await client
      .from("menu_items")
      .update({
        name: input.name,
        description: input.description,
        portion_description: input.portionDescription,
        category: input.category,
        dietary_type: input.dietaryType,
        allergen_tags: [...input.allergenTags],
        base_price_paise: input.basePricePaise,
        packaging_fee_paise: input.packagingFeePaise,
        ...(input.photoUrl !== undefined ? { photo_url: input.photoUrl } : {}),
        ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      })
      .eq("id", input.id)
      .eq("kitchen_id", input.kitchenId)
      .select("*")
      .single();

    if (error) {
      throw mapPostgresError(error, "Unable to update menu item.");
    }
    return data;
  }

  const { data, error } = await client
    .from("menu_items")
    .insert({
      kitchen_id: input.kitchenId,
      name: input.name,
      description: input.description,
      portion_description: input.portionDescription,
      category: input.category,
      dietary_type: input.dietaryType,
      allergen_tags: [...input.allergenTags],
      base_price_paise: input.basePricePaise,
      packaging_fee_paise: input.packagingFeePaise,
      ...(input.photoUrl !== undefined ? { photo_url: input.photoUrl } : {}),
      ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to create menu item.");
  }

  return data;
}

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
 * Fetches a single schedule joined with its scheduled portion items and dish definitions.
 */
export async function getScheduleWithItems(
  client: TypedSupabaseClient,
  scheduleId: string
): Promise<ScheduleWithItems | null> {
  const { data, error } = await client
    .from("menu_schedules")
    .select("*, menu_schedule_items(*, menu_items(*))")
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
    .select("*, menu_schedule_items(*, menu_items(*))")
    .eq("kitchen_id", kitchenId)
    .eq("status", "published")
    .order("service_date", { ascending: true })
    .order("order_cutoff_at", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch kitchen menu schedules.");
  }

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

  if (schedError) {
    throw mapPostgresError(schedError, "Unable to create meal schedule.");
  }

  if (input.items.length === 0) {
    return { schedule, items: [] };
  }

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
