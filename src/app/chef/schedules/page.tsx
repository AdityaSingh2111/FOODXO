// src/app/chef/schedules/page.tsx
// Non-indexed Chef meal schedule publication and inventory route (/chef/schedules).
import { ChefHat } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefSchedulePublisher } from "@/features/chef/chef-schedule-publisher";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getIstDateString } from "@/lib/utils/time";
import { DIETARY_TYPES, MEAL_CATEGORIES } from "@/lib/validation";
import {
  listChefMenuItems,
  listPublishedKitchenSchedulesWithItems,
} from "@/server/domains/catalog/catalog.service";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";

import type { MealCategory } from "@/config/defaults";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Meal Schedules",
  description: "Publish daily IST meal slots and track scheduled dish portions.",
  canonicalPath: routes.chef.schedules,
  noIndex: true,
});

function toMealCategory(raw: string): MealCategory {
  return (MEAL_CATEGORIES as readonly string[]).includes(raw) ? (raw as MealCategory) : "lunch";
}

function toDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

/**
 * Chef schedules route (`/chef/schedules`).
 */
export default async function ChefSchedulesPage() {
  let kitchen: Awaited<ReturnType<typeof getChefOwnKitchen>> | null = null;
  try {
    kitchen = await getChefOwnKitchen();
  } catch {
    kitchen = null;
  }

  if (!kitchen) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="Kitchen profile required"
        description="Your chef account must have an approved kitchen profile before publishing schedules."
      />
    );
  }

  const [schedulesRaw, menuItemsRaw] = await Promise.all([
    listPublishedKitchenSchedulesWithItems(kitchen.id),
    listChefMenuItems(),
  ]);

  const activeDishes = menuItemsRaw
    .filter((item) => item.is_active)
    .map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      portionDescription: item.portion_description,
      category: toMealCategory(item.category),
      dietaryType: toDietaryType(item.dietary_type),
      allergenTags: item.allergen_tags,
      basePricePaise: item.base_price_paise,
      packagingFeePaise: item.packaging_fee_paise,
      isActive: item.is_active,
    }));

  const schedules = schedulesRaw.map((schedule) => ({
    id: schedule.id,
    serviceDate: schedule.service_date,
    mealSlot: schedule.meal_slot,
    orderCutoffAt: schedule.order_cutoff_at,
    deliveryWindowStart: schedule.delivery_window_start,
    deliveryWindowEnd: schedule.delivery_window_end,
    items: schedule.menu_schedule_items.map((entry) => ({
      id: entry.id,
      dishName: entry.menu_items?.name ?? "Scheduled dish",
      unitPricePaise: entry.override_price_paise ?? entry.menu_items?.base_price_paise ?? 0,
      totalPortions: entry.total_portions,
      reservedPortions: entry.reserved_portions,
      soldPortions: entry.sold_portions,
      maxPerOrder: entry.max_per_order,
    })),
  }));

  return (
    <ChefSchedulePublisher
      schedules={schedules}
      activeDishes={activeDishes}
      defaultServiceDate={getIstDateString(new Date())}
    />
  );
}
