// src/server/data/repositories/catalog-discovery.repo.ts
// Lightweight batch queries for public kitchen schedule cutoffs, menu search terms, Pure Veg flags, and tiffin signals.
import "server-only";

import { DIETARY_TYPES, TIFFIN_MEAL_SLOTS, weeklyMenuSchema } from "@/lib/validation";
import { mapPostgresError } from "@/server/data/pg-error";

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface PublicKitchenScheduleCutoffRow {
  readonly kitchen_id: string;
  readonly meal_slot: string;
  readonly order_cutoff_at: string;
}

export interface KitchenDiscoveryEnrichment {
  readonly kitchenId: string;
  readonly coverImageUrl: string | null;
  readonly dietaryTypes: readonly DietaryType[];
  readonly isPureVeg: boolean;
  readonly isVerifiedChef: boolean;
  readonly hasTiffinPlans: boolean;
  readonly lowestPerMealPaise: number | null;
  readonly weeklyMenuPreview: {
    readonly planName: string;
    readonly mealSlot: TiffinMealSlot;
    readonly serviceDays: TiffinServiceDays;
    readonly menu: WeeklyMenu;
  } | null;
  readonly planSlots: readonly TiffinMealSlot[];
  readonly searchableDishes: readonly string[];
}

/**
 * Lists published meal schedules with cutoffs strictly after `afterIso`, ordered soonest-first.
 */
export async function listUpcomingPublishedScheduleCutoffs(
  client: TypedSupabaseClient,
  kitchenIds: readonly string[],
  afterIso: string
): Promise<PublicKitchenScheduleCutoffRow[]> {
  if (kitchenIds.length === 0) {
    return [];
  }

  const { data, error } = await client
    .from("menu_schedules")
    .select("kitchen_id, meal_slot, order_cutoff_at")
    .in("kitchen_id", [...kitchenIds])
    .eq("status", "published")
    .gt("order_cutoff_at", afterIso)
    .order("order_cutoff_at", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch upcoming kitchen meal schedules.");
  }

  return data ?? [];
}

function isValidDietaryType(raw: string): raw is DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw);
}

function isValidTiffinSlot(raw: string): raw is TiffinMealSlot {
  return (TIFFIN_MEAL_SLOTS as readonly string[]).includes(raw);
}

export interface PreloadedKitchenDiscoveryMeta {
  readonly id: string;
  readonly is_pure_veg: boolean;
  readonly is_verified_chef: boolean;
  readonly cover_image_url: string | null;
}

/**
 * Batch-loads discovery enrichment (photos, Pure Veg flags, dietary types, tiffin plan previews,
 * and dish names) for public kitchens in parallel RLS-enforced queries, skipping the duplicate
 * kitchens table lookup when callers supply `preloadedKitchenMeta`.
 */
export async function batchLoadKitchenDiscoveryEnrichments(
  client: TypedSupabaseClient,
  kitchenIds: readonly string[],
  preloadedKitchenMeta?: readonly PreloadedKitchenDiscoveryMeta[]
): Promise<Map<string, KitchenDiscoveryEnrichment>> {
  if (kitchenIds.length === 0) {
    return new Map();
  }

  const ids = [...kitchenIds];
  const kitchenQuery = preloadedKitchenMeta
    ? Promise.resolve({ data: preloadedKitchenMeta, error: null })
    : client
        .from("kitchens")
        .select("id, is_pure_veg, is_verified_chef, cover_image_url")
        .in("id", ids);

  const [kitchenRes, menuRes, planRes] = await Promise.all([
    kitchenQuery,
    client
      .from("menu_items")
      .select("kitchen_id, name, dietary_type, photo_url")
      .in("kitchen_id", ids)
      .eq("is_active", true),
    client
      .from("tiffin_plans")
      .select(
        "kitchen_id, name, meal_slot, service_days, dietary_type, price_paise, meal_credits, weekly_menu"
      )
      .in("kitchen_id", ids)
      .eq("is_active", true)
      .order("meal_credits", { ascending: true }),
  ]);

  if (kitchenRes.error) {
    throw mapPostgresError(kitchenRes.error, "Unable to load kitchen metadata.");
  }
  if (menuRes.error) {
    throw mapPostgresError(menuRes.error, "Unable to load kitchen menu items.");
  }
  if (planRes.error) {
    throw mapPostgresError(planRes.error, "Unable to load tiffin plans.");
  }

  const pureVegByKitchen = new Map<string, boolean>(
    (kitchenRes.data ?? []).map((row) => [row.id, Boolean(row.is_pure_veg)])
  );
  const verifiedChefByKitchen = new Map<string, boolean>(
    (kitchenRes.data ?? []).map((row) => [row.id, Boolean(row.is_verified_chef)])
  );
  const coverImageByKitchen = new Map<string, string | null>(
    (kitchenRes.data ?? []).map((row) => [row.id, row.cover_image_url ?? null])
  );
  const menuItems = menuRes.data ?? [];
  const plans = planRes.data ?? [];
  const result = new Map<string, KitchenDiscoveryEnrichment>();

  for (const id of ids) {
    const items = menuItems.filter((item) => item.kitchen_id === id);
    const kitchenPlans = plans.filter((plan) => plan.kitchen_id === id);

    // Lead with real dish photo, falling back to verified kitchen workspace cover image.
    const coverImageUrl =
      items.find((item) => Boolean(item.photo_url))?.photo_url ??
      coverImageByKitchen.get(id) ??
      null;
    const dietarySet = new Set<DietaryType>();
    for (const item of items) {
      if (isValidDietaryType(item.dietary_type)) dietarySet.add(item.dietary_type);
    }
    for (const plan of kitchenPlans) {
      if (isValidDietaryType(plan.dietary_type)) dietarySet.add(plan.dietary_type);
    }
    const dietaryTypes = DIETARY_TYPES.filter((type) => dietarySet.has(type));

    let lowestPerMealPaise: number | null = null;
    for (const plan of kitchenPlans) {
      if (plan.meal_credits <= 0) continue;
      const perMeal = Math.round(plan.price_paise / plan.meal_credits);
      if (lowestPerMealPaise === null || perMeal < lowestPerMealPaise) {
        lowestPerMealPaise = perMeal;
      }
    }

    let weeklyMenuPreview: KitchenDiscoveryEnrichment["weeklyMenuPreview"] = null;
    for (const plan of kitchenPlans) {
      const parsedMenu = weeklyMenuSchema.safeParse(plan.weekly_menu);
      if (parsedMenu.success) {
        weeklyMenuPreview = {
          planName: plan.name,
          mealSlot: isValidTiffinSlot(plan.meal_slot) ? plan.meal_slot : "lunch",
          serviceDays: plan.service_days === "weekdays_6d" ? "weekdays_6d" : "everyday",
          menu: parsedMenu.data,
        };
        break;
      }
    }

    const planSlots = [...new Set(kitchenPlans.map((plan) => plan.meal_slot))].filter(
      isValidTiffinSlot
    );

    result.set(id, {
      kitchenId: id,
      coverImageUrl,
      dietaryTypes,
      isPureVeg: pureVegByKitchen.get(id) ?? false,
      isVerifiedChef: verifiedChefByKitchen.get(id) ?? false,
      hasTiffinPlans: kitchenPlans.length > 0,
      lowestPerMealPaise,
      weeklyMenuPreview,
      planSlots,
      searchableDishes: [...new Set(items.map((item) => item.name).filter(Boolean))],
    });
  }

  return result;
}
