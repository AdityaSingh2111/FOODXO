// src/server/domains/catalog/catalog.service.ts
// Chef dish management and published daily schedule workflows scoped to verified kitchen ownership.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { menuItemInputSchema, publishScheduleSchema, uuidSchema } from "@/lib/validation";
import {
  createMenuScheduleWithItems,
  getPublishedSchedulesByKitchen,
  getScheduleWithItems,
  listKitchenMenuItems,
  listPublishedSchedulesWithItemsByKitchen,
  listUpcomingPublishedScheduleCutoffs,
  upsertMenuItem,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";

import type { Tables } from "@/server/data/database.types";
import type { CreatedScheduleWithItems, ScheduleWithItems } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const chefMenuItemPayloadSchema = menuItemInputSchema.extend({
  id: uuidSchema.optional(),
  photoUrl: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
});

/**
 * Lists all dish entries owned by the authenticated chef's kitchen.
 */
export async function listChefMenuItems(
  client?: TypedSupabaseClient
): Promise<Tables<"menu_items">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  return listKitchenMenuItems(db, kitchen.id, true);
}

/**
 * Validates and creates/updates a reusable menu item owned by the chef's kitchen.
 */
export async function upsertChefMenuItem(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"menu_items">> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  const parsed = chefMenuItemPayloadSchema.parse(input);

  return upsertMenuItem(db, {
    kitchenId: kitchen.id,
    name: parsed.name,
    description: parsed.description,
    portionDescription: parsed.portionDescription,
    category: parsed.category,
    dietaryType: parsed.dietaryType,
    allergenTags: parsed.allergenTags,
    basePricePaise: parsed.basePricePaise,
    packagingFeePaise: parsed.packagingFeePaise,
    ...(parsed.id !== undefined ? { id: parsed.id } : {}),
    ...(parsed.photoUrl !== undefined ? { photoUrl: parsed.photoUrl } : {}),
    ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
  });
}

/**
 * Lists currently published daily schedules for `kitchenId`.
 */
export async function listPublishedKitchenSchedules(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"menu_schedules">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(kitchenId);
  return getPublishedSchedulesByKitchen(db, validatedId);
}

/**
 * Validates `publishScheduleSchema`, verifies chef ownership of all menu items,
 * and publishes a date-scoped daily meal schedule atomically.
 */
export async function publishChefSchedule(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<CreatedScheduleWithItems> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);

  if (kitchen.status !== "approved") {
    throw new AppError("FORBIDDEN", "Only approved kitchens can publish meal schedules.");
  }

  const parsed = publishScheduleSchema.parse(input);
  const ownedItems = await listKitchenMenuItems(db, kitchen.id, false);
  const ownedIds = new Set(ownedItems.map((item) => item.id));

  for (const item of parsed.items) {
    if (!ownedIds.has(item.menuItemId)) {
      throw new AppError(
        "FORBIDDEN",
        "All scheduled items must be active dishes owned by your kitchen."
      );
    }
  }

  return createMenuScheduleWithItems(db, {
    kitchenId: kitchen.id,
    serviceDate: parsed.serviceDate,
    mealSlot: parsed.mealSlot,
    orderCutoffAt: parsed.orderCutoffAt,
    deliveryWindowStart: parsed.deliveryWindowStart,
    deliveryWindowEnd: parsed.deliveryWindowEnd,
    status: "published",
    items: parsed.items.map((item) => ({
      menuItemId: item.menuItemId,
      totalPortions: item.totalPortions,
      maxPerOrder: item.maxPerOrder,
      ...(item.overridePricePaise !== undefined
        ? { overridePricePaise: item.overridePricePaise }
        : {}),
    })),
  });
}

/**
 * Lists published meal schedules with dishes and remaining portions for a kitchen detail page.
 */
export async function listPublishedKitchenSchedulesWithItems(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems[]> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(kitchenId);
  return listPublishedSchedulesWithItemsByKitchen(db, validatedId);
}

/**
 * Fetches a single published schedule with items for checkout preview, or throws `NOT_FOUND`.
 */
export async function getPublishedScheduleWithItems(
  scheduleId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(scheduleId);
  const schedule = await getScheduleWithItems(db, validatedId);

  if (!schedule || schedule.status !== "published") {
    throw new AppError("NOT_FOUND", "Published meal schedule not found.");
  }

  return schedule;
}

/**
 * Fetches schedule metadata for an existing customer/chef/admin order without requiring active `published` status.
 */
export async function getOrderScheduleSummary(
  scheduleId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems | null> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(scheduleId);
  return getScheduleWithItems(db, validatedId);
}

export interface PublicKitchenNextSlot {
  readonly kitchenId: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
}

/**
 * Returns each public kitchen's nearest open upcoming meal schedule keyed by kitchen ID.
 */
export async function listPublicKitchenNextSlots(
  kitchenIds: readonly string[],
  client?: TypedSupabaseClient
): Promise<Record<string, PublicKitchenNextSlot>> {
  const validIds = kitchenIds
    .map((id) => uuidSchema.safeParse(id))
    .filter((parsed): parsed is { success: true; data: string } => parsed.success)
    .map((parsed) => parsed.data);

  if (validIds.length === 0) {
    return {};
  }

  const db = client ?? (await createServerSupabaseClient());
  const rows = await listUpcomingPublishedScheduleCutoffs(db, validIds, new Date().toISOString());

  const nextByKitchen: Record<string, PublicKitchenNextSlot> = {};
  for (const row of rows) {
    if (!nextByKitchen[row.kitchen_id]) {
      nextByKitchen[row.kitchen_id] = {
        kitchenId: row.kitchen_id,
        mealSlot: row.meal_slot,
        orderCutoffAt: row.order_cutoff_at,
      };
    }
  }

  return nextByKitchen;
}
