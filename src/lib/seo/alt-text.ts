// src/lib/seo/alt-text.ts
// Deterministic, descriptive image alt-text builders for storefronts, cards, and dish photography.
import { brandConfig } from "@/config/brand";

import type { DietaryType } from "@/lib/validation/catalog.schema";

const DIET_ALT_LABEL: Record<DietaryType, string> = {
  veg: "vegetarian",
  egg: "eggetarian",
  non_veg: "non-vegetarian",
};

/**
 * Builds descriptive alt text for kitchen storefront cover banners and discovery cards.
 */
export function buildKitchenCoverAlt(input: {
  readonly kitchenName: string;
  readonly localityName?: string | undefined;
  readonly isPureVeg?: boolean | undefined;
}): string {
  const name = input.kitchenName.trim() || `${brandConfig.name} home kitchen`;
  const style = input.isPureVeg ? "Pure Veg homestyle kitchen" : "homestyle kitchen";
  return input.localityName?.trim()
    ? `${name} — ${style} in ${input.localityName.trim()}`
    : `${name} ${style}`;
}

/**
 * Builds descriptive alt text for individual home-cooked dish photos.
 */
export function buildDishPhotoAlt(input: {
  readonly dishName: string;
  readonly dietaryType?: DietaryType | undefined;
  readonly mealSlot?: string | undefined;
  readonly kitchenName?: string | undefined;
}): string {
  const dish = input.dishName.trim();
  if (!dish) {
    return `Freshly cooked home meal on ${brandConfig.name}`;
  }
  const dietPrefix = input.dietaryType ? `${DIET_ALT_LABEL[input.dietaryType]} ` : "";
  const slotPart = input.mealSlot?.trim() ? ` ${input.mealSlot.trim()} dish` : " homemade dish";
  const kitchenPart = input.kitchenName?.trim() ? ` by ${input.kitchenName.trim()}` : "";
  return `${dish} — ${dietPrefix}${slotPart}${kitchenPart}`.replace(/\s+/g, " ").trim();
}

/**
 * Builds descriptive alt text for verified home kitchen workspace photos.
 */
export function buildWorkspacePhotoAlt(kitchenName: string): string {
  const name = kitchenName.trim() || brandConfig.name;
  return `${name} verified home kitchen workspace`;
}
