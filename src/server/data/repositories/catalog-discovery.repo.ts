// src/server/data/repositories/catalog-discovery.repo.ts
// Lightweight batch queries for public kitchen schedule cutoffs, menu search terms, and tiffin signals.
import "server-only";

import { DIETARY_TYPES, weeklyMenuSchema } from "@/lib/validation";
import { mapPostgresError } from "@/server/data/pg-error";

import type { WeeklyMenu } from "@/lib/validation";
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
  readonly hasTiffinPlans: boolean;
  readonly lowestPerMealPaise: number | null;
  readonly weeklyMenuPreview: {
    readonly planName: string;
    readonly mealSlot: "lunch" | "dinner";
    readonly menu: WeeklyMenu;
  } | null;
  readonly planSlots: readonly ("lunch" | "dinner")[];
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

/**
 * Batch-loads discovery enrichment (photos, dietary classifications, tiffin plan previews,
 * and dish names) for public kitchens in two parallel RLS-enforced queries.
 */
export async function batchLoadKitchenDiscoveryEnrichments(
  client: TypedSupabaseClient,
  kitchenIds: readonly string[]
): Promise<Map<string, KitchenDiscoveryEnrichment>> {
  if (kitchenIds.length === 0) {
    return new Map();
  }

  const ids = [...kitchenIds];
  const [menuRes, planRes] = await Promise.all([
    client
      .from("menu_items")
      .select("kitchen_id, name, dietary_type, photo_url")
      .in("kitchen_id", ids)
      .eq("is_active", true),
    client
      .from("tiffin_plans")
      .select("kitchen_id, name, meal_slot, dietary_type, price_paise, meal_credits, weekly_menu")
      .in("kitchen_id", ids)
      .eq("is_active", true)
      .order("meal_credits", { ascending: true }),
  ]);

  if (menuRes.error) {
    throw mapPostgresError(menuRes.error, "Unable to load kitchen menu items.");
  }
  if (planRes.error) {
    throw mapPostgresError(planRes.error, "Unable to load tiffin plans.");
  }

  const menuItems = menuRes.data ?? [];
  const plans = planRes.data ?? [];
  const result = new Map<string, KitchenDiscoveryEnrichment>();

  for (const id of ids) {
    const items = menuItems.filter((item) => item.kitchen_id === id);
    const kitchenPlans = plans.filter((plan) => plan.kitchen_id === id);

    const coverImageUrl = items.find((item) => Boolean(item.photo_url))?.photo_url ?? null;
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
          mealSlot: plan.meal_slot === "dinner" ? "dinner" : "lunch",
          menu: parsedMenu.data,
        };
        break;
      }
    }

    const planSlots = [...new Set(kitchenPlans.map((plan) => plan.meal_slot))].filter(
      (slot): slot is "lunch" | "dinner" => slot === "lunch" || slot === "dinner"
    );

    result.set(id, {
      kitchenId: id,
      coverImageUrl,
      dietaryTypes,
      isPureVeg: dietaryTypes.length > 0 && dietaryTypes.every((type) => type === "veg"),
      hasTiffinPlans: kitchenPlans.length > 0,
      lowestPerMealPaise,
      weeklyMenuPreview,
      planSlots,
      searchableDishes: [...new Set(items.map((item) => item.name).filter(Boolean))],
    });
  }

  return result;
}
