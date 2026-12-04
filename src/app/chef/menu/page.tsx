// src/app/chef/menu/page.tsx
// Non-indexed Chef dish catalog management route (/chef/menu).
import { ChefHat } from "lucide-react";

import { SsrLoadFallback } from "@/components/patterns";
import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefMenuManager } from "@/features/chef/chef-menu-manager";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { DIETARY_TYPES, MEAL_CATEGORIES } from "@/lib/validation";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listChefMenuItems } from "@/server/domains/catalog/catalog.service";

import type { MealCategory } from "@/config/defaults";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Dish Catalog",
  description: "Manage your home kitchen dishes, prices, dietary marks, and allergens.",
  canonicalPath: routes.chef.menu,
  noIndex: true,
});

function toMealCategory(raw: string): MealCategory {
  return (MEAL_CATEGORIES as readonly string[]).includes(raw) ? (raw as MealCategory) : "lunch";
}

function toDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

/**
 * Chef menu management page (`/chef/menu`).
 */
export default async function ChefMenuPage() {
  const result = await loadProtectedSsr(() => listChefMenuItems(), {
    context: "chef.menu",
    loginNextPath: routes.chef.menu,
  });

  if (!result.ok) {
    if (result.kind === "not_found") {
      return (
        <EmptyState
          icon={<ChefHat className="size-5" />}
          title="Kitchen profile required"
          description="Your chef account is not linked to an active kitchen catalog yet."
        />
      );
    }
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load dish catalog"
        description="We could not retrieve your kitchen dish catalog right now. Please try again."
        homeHref={routes.chef.dashboard}
        homeLabel="Chef overview"
      />
    );
  }

  const itemsRaw = result.data;

  return (
    <ChefMenuManager
      initialItems={itemsRaw.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        portionDescription: item.portion_description,
        category: toMealCategory(item.category),
        dietaryType: toDietaryType(item.dietary_type),
        allergenTags: item.allergen_tags,
        basePricePaise: item.base_price_paise,
        packagingFeePaise: item.packaging_fee_paise,
        photoUrl: item.photo_url,
        isActive: item.is_active,
      }))}
    />
  );
}
