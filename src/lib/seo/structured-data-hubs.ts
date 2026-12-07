// src/lib/seo/structured-data-hubs.ts
// Schema.org JSON-LD builders for Menu, FAQPage, and Locality ItemList rich search results.
import { appConfig } from "@/config/app";
import { brandConfig } from "@/config/brand";
import { sanitizePublicHttpsImageUrl } from "@/lib/config/site-url";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { assertPaise, formatInrFromPaise } from "@/lib/utils/money";

import type { DietaryType } from "@/lib/validation/catalog.schema";

const DIET_SCHEMA_MAP: Record<DietaryType, string> = {
  veg: "https://schema.org/VegetarianDiet",
  egg: "https://schema.org/VegetarianDiet",
  non_veg: "https://schema.org/OmnivoreDiet",
};

export interface KitchenMenuSectionInput {
  readonly name: string;
  readonly items: readonly {
    readonly name: string;
    readonly description: string;
    readonly pricePaise: number;
    readonly isAvailable: boolean;
    readonly dietaryType?: DietaryType | undefined;
    readonly imageUrl?: string | null | undefined;
  }[];
}

export interface KitchenMenuJsonLdInput {
  readonly menuId?: string | undefined;
  readonly kitchenName: string;
  readonly kitchenUrl: string;
  readonly sections: readonly KitchenMenuSectionInput[];
}

export interface TiffinPlanJsonLdInput {
  readonly id: string;
  readonly name: string;
  readonly mealSlot: string;
  readonly mealCredits: number;
  readonly pricePaise: number;
  readonly serviceDays?: string | undefined;
}

export interface FaqJsonLdItem {
  readonly question: string;
  readonly answerText: string;
}

export interface LocalityItemListJsonLdInput {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly items: readonly { readonly name: string; readonly url: string }[];
}

/** Builds Schema.org `Menu` JSON-LD with `MenuSection` and `MenuItem` pricing derived from paise. */
export function buildKitchenMenuJsonLd(input: KitchenMenuJsonLdInput): Record<string, unknown> {
  const nonEmptySections = input.sections.filter((section) => section.items.length > 0);
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    ...(input.menuId ? { "@id": input.menuId } : {}),
    name: `${input.kitchenName} Menu`,
    url: input.kitchenUrl,
    inLanguage: "en-IN",
    hasMenuSection: nonEmptySections.map((section) => ({
      "@type": "MenuSection",
      name: section.name,
      hasMenuItem: section.items.map((item) => {
        const safePaise = assertPaise(item.pricePaise, "pricePaise");
        const safeImage = item.imageUrl ? sanitizePublicHttpsImageUrl(item.imageUrl) : null;
        return {
          "@type": "MenuItem",
          name: item.name,
          ...(item.description.trim() ? { description: item.description.trim() } : {}),
          ...(safeImage ? { image: safeImage } : {}),
          ...(item.dietaryType ? { suitableForDiet: DIET_SCHEMA_MAP[item.dietaryType] } : {}),
          offers: {
            "@type": "Offer",
            priceCurrency: appConfig.currency,
            price: (safePaise / 100).toFixed(2),
            availability: item.isAvailable
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
          },
        };
      }),
    })),
  };
}

/** Groups storefront schedule dish views by meal slot and builds Schema.org `Menu` JSON-LD, or `null` if empty. */
export function buildMenuJsonLdFromSchedules(input: {
  readonly menuId?: string | undefined;
  readonly kitchenName: string;
  readonly kitchenUrl: string;
  readonly schedules: readonly {
    readonly mealSlot: string;
    readonly items: readonly {
      readonly name: string;
      readonly description: string;
      readonly unitPricePaise: number;
      readonly remainingPortions: number;
      readonly dietaryType?: DietaryType | undefined;
      readonly photoUrl?: string | null | undefined;
    }[];
  }[];
}): Record<string, unknown> | null {
  const bySlot = new Map<string, KitchenMenuSectionInput["items"][number][]>();
  for (const schedule of input.schedules) {
    const existing = bySlot.get(schedule.mealSlot) ?? [];
    for (const dish of schedule.items) {
      if (dish.unitPricePaise > 0) {
        existing.push({
          name: dish.name,
          description: dish.description,
          pricePaise: dish.unitPricePaise,
          isAvailable: dish.remainingPortions > 0,
          dietaryType: dish.dietaryType,
          imageUrl: dish.photoUrl,
        });
      }
    }
    bySlot.set(schedule.mealSlot, existing);
  }
  const sections: KitchenMenuSectionInput[] = Array.from(bySlot.entries())
    .filter(([, items]) => items.length > 0)
    .map(([slot, items]) => ({ name: `${slot.charAt(0).toUpperCase()}${slot.slice(1)}`, items }));

  if (sections.length === 0) return null;
  return buildKitchenMenuJsonLd({
    ...(input.menuId ? { menuId: input.menuId } : {}),
    kitchenName: input.kitchenName,
    kitchenUrl: input.kitchenUrl,
    sections,
  });
}

/**
 * Builds Schema.org `Product` + INR `Offer` JSON-LD objects matching visible tiffin plan summary items 1:1.
 */
export function buildTiffinPlansJsonLd(input: {
  readonly kitchenName: string;
  readonly kitchenUrl: string;
  readonly imageUrl?: string | undefined;
  readonly plans: readonly TiffinPlanJsonLdInput[];
}): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  for (const plan of input.plans) {
    if (plan.pricePaise <= 0 || plan.mealCredits <= 0) {
      continue;
    }
    const safePaise = assertPaise(plan.pricePaise, "pricePaise");
    const perMealPaise = Math.round(safePaise / plan.mealCredits);
    const cadenceLabel = plan.serviceDays === "weekdays_6d" ? "Mon–Sat" : "Everyday (Mon–Sun)";
    results.push({
      "@context": "https://schema.org",
      "@type": "Product",
      "@id": `${input.kitchenUrl}#tiffin-plan-${plan.id}`,
      name: plan.name,
      description: `${cadenceLabel} ${plan.mealSlot} homemade tiffin plan by ${input.kitchenName} (${plan.mealCredits} meals, ${formatInrFromPaise(perMealPaise)}/meal).`,
      ...(input.imageUrl ? { image: input.imageUrl } : {}),
      brand: {
        "@type": "Brand",
        name: brandConfig.name,
      },
      offers: {
        "@type": "Offer",
        priceCurrency: appConfig.currency,
        price: (safePaise / 100).toFixed(2),
        availability: "https://schema.org/InStock",
        url: `${input.kitchenUrl}?tab=plans`,
      },
    });
  }
  return results;
}

/** Builds Schema.org `FAQPage` JSON-LD aligned 1:1 with visible FAQ questions and answers. */
export function buildFaqPageJsonLd(faqs: readonly FaqJsonLdItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answerText,
      },
    })),
  };
}

/**
 * Builds Schema.org `ItemList` JSON-LD for hubs when at least 2 items exist (`null` otherwise).
 */
export function buildLocalityItemListJsonLd(
  input: LocalityItemListJsonLdInput
): Record<string, unknown> | null {
  if (input.items.length < SEO_LIMITS.minItemListItems) {
    return null;
  }
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: input.name,
    description: input.description,
    url: input.url,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}
