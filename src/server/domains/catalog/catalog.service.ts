// src/server/domains/catalog/catalog.service.ts
// Chef dish management and published daily schedule workflows scoped to verified kitchen ownership.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import {
  dishPhotoUrlSchema,
  menuItemInputSchema,
  publishScheduleSchema,
  uuidSchema,
} from "@/lib/validation";
import {
  batchLoadKitchenDiscoveryEnrichments,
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

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { Tables } from "@/server/data/database.types";
import type { CreatedScheduleWithItems, ScheduleWithItems } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const chefMenuItemPayloadSchema = menuItemInputSchema.extend({
  id: uuidSchema.optional(),
  photoUrl: dishPhotoUrlSchema.nullable().optional(),
  isActive: z.boolean().optional(),
});

/** Lists all dish entries owned by the authenticated chef's kitchen. */
export async function listChefMenuItems(
  client?: TypedSupabaseClient
): Promise<Tables<"menu_items">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  return listKitchenMenuItems(db, kitchen.id, true);
}

/** Validates and creates/updates a reusable menu item owned by the chef's kitchen. */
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

/** Lists currently published daily schedules for `kitchenId`. */
export async function listPublishedKitchenSchedules(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"menu_schedules">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(kitchenId);
  return getPublishedSchedulesByKitchen(db, validatedId);
}

/** Validates `publishScheduleSchema`, verifies chef ownership, and publishes a meal schedule atomically. */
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

/** Lists published meal schedules with dishes and remaining portions for a kitchen detail page. */
export async function listPublishedKitchenSchedulesWithItems(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listPublishedSchedulesWithItemsByKitchen(db, uuidSchema.parse(kitchenId));
}

/** Fetches a single published schedule with items for checkout preview, or throws `NOT_FOUND`. */
export async function getPublishedScheduleWithItems(
  scheduleId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems> {
  const db = client ?? (await createServerSupabaseClient());
  const schedule = await getScheduleWithItems(db, uuidSchema.parse(scheduleId));
  if (!schedule || schedule.status !== "published") {
    throw new AppError("NOT_FOUND", "Published meal schedule not found.");
  }
  return schedule;
}

/** Fetches schedule metadata for an existing customer/chef/admin order without requiring `published` status. */
export async function getOrderScheduleSummary(
  scheduleId: string,
  client?: TypedSupabaseClient
): Promise<ScheduleWithItems | null> {
  const db = client ?? (await createServerSupabaseClient());
  return getScheduleWithItems(db, uuidSchema.parse(scheduleId));
}

export interface PublicKitchenNextSlot {
  readonly kitchenId: string;
  readonly mealSlot: string;
  readonly orderCutoffAt: string;
}

export interface PublicKitchenDiscoverySignal {
  readonly nextSlotLabel: string | null;
  readonly nextCutoffAt: string | null;
  readonly openSlots: readonly string[];
  readonly coverImageUrl: string | null;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef: boolean;
  readonly dietaryTypes: readonly DietaryType[];
  readonly hasTiffinPlans: boolean;
  readonly lowestPerMealPaise: number | null;
  readonly weeklyMenuPreview: {
    readonly planName: string;
    readonly mealSlot: TiffinMealSlot;
    readonly serviceDays: TiffinServiceDays;
    readonly menu: WeeklyMenu;
  } | null;
  readonly searchableDishes: readonly string[];
}

/** Returns each public kitchen's nearest open upcoming meal schedule keyed by kitchen ID. */
export async function listPublicKitchenNextSlots(
  kitchenIds: readonly string[],
  client?: TypedSupabaseClient
): Promise<Record<string, PublicKitchenNextSlot>> {
  const signals = await listPublicKitchenDiscoverySignals(kitchenIds, client);
  const nextByKitchen: Record<string, PublicKitchenNextSlot> = {};
  for (const [kitchenId, signal] of Object.entries(signals)) {
    if (signal.nextSlotLabel && signal.nextCutoffAt) {
      nextByKitchen[kitchenId] = {
        kitchenId,
        mealSlot: signal.nextSlotLabel,
        orderCutoffAt: signal.nextCutoffAt,
      };
    }
  }
  return nextByKitchen;
}

/** Loads open slots, dietary flags, dish names, cover images, and tiffin previews per kitchen ID. */
export async function listPublicKitchenDiscoverySignals(
  kitchenIds: readonly string[],
  client?: TypedSupabaseClient
): Promise<Record<string, PublicKitchenDiscoverySignal>> {
  const validIds = kitchenIds
    .map((id) => uuidSchema.safeParse(id))
    .filter((parsed): parsed is { success: true; data: string } => parsed.success)
    .map((parsed) => parsed.data);

  if (validIds.length === 0) return {};

  const db = client ?? (await createServerSupabaseClient());
  const [cutoffs, enrichments] = await Promise.all([
    listUpcomingPublishedScheduleCutoffs(db, validIds, new Date().toISOString()),
    batchLoadKitchenDiscoveryEnrichments(db, validIds),
  ]);

  const cutoffsByKitchen = new Map<string, typeof cutoffs>();
  for (const row of cutoffs) {
    const existing = cutoffsByKitchen.get(row.kitchen_id) ?? [];
    existing.push(row);
    cutoffsByKitchen.set(row.kitchen_id, existing);
  }

  const result: Record<string, PublicKitchenDiscoverySignal> = {};
  for (const kitchenId of validIds) {
    const kitchenCutoffs = cutoffsByKitchen.get(kitchenId) ?? [];
    const enrich = enrichments.get(kitchenId);
    const openSlots = [
      ...new Set([...kitchenCutoffs.map((c) => c.meal_slot), ...(enrich?.planSlots ?? [])]),
    ];

    result[kitchenId] = {
      nextSlotLabel: kitchenCutoffs[0]?.meal_slot ?? null,
      nextCutoffAt: kitchenCutoffs[0]?.order_cutoff_at ?? null,
      openSlots,
      coverImageUrl: enrich?.coverImageUrl ?? null,
      isPureVeg: enrich?.isPureVeg ?? false,
      isVerifiedChef: enrich?.isVerifiedChef ?? false,
      dietaryTypes: enrich?.dietaryTypes ?? [],
      hasTiffinPlans: enrich?.hasTiffinPlans ?? false,
      lowestPerMealPaise: enrich?.lowestPerMealPaise ?? null,
      weeklyMenuPreview: enrich?.weeklyMenuPreview ?? null,
      searchableDishes: enrich?.searchableDishes ?? [],
    };
  }
  return result;
}
