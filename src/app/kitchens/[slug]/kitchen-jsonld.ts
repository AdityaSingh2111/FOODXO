// src/app/kitchens/[slug]/kitchen-jsonld.ts
// JSON-LD schema builders & 1:1 breadcrumb builder for KitchenDetailPage
// (FoodEstablishment, AggregateRating, Menu, Product/Offer tiffin plans, and BreadcrumbList).
import { routes } from "@/config/routes";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
import { pickSafePublicImageUrl } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import {
  buildMenuJsonLdFromSchedules,
  buildTiffinPlansJsonLd,
} from "@/lib/seo/structured-data-hubs";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";
import type { TiffinPlanCardItem } from "@/features/subscriptions/types";
import type { BreadcrumbJsonLdItem } from "@/lib/seo/structured-data";

export interface KitchenBreadcrumbLink extends BreadcrumbJsonLdItem {
  readonly path: string;
}

/**
 * Builds the 5-level storefront breadcrumb list (`Home / Kitchens / City / Locality / Kitchen`)
 * when locality metadata is present, degrading cleanly to 3 levels otherwise.
 * Shared 1:1 between visible `<nav aria-label="Breadcrumb">` and `BreadcrumbList` JSON-LD.
 */
export function buildKitchenBreadcrumbItems(input: {
  readonly baseUrl: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly localityName?: string | undefined;
  readonly localitySlug?: string | undefined;
  readonly cityName?: string | undefined;
}): readonly KitchenBreadcrumbLink[] {
  const baseUrl = input.baseUrl.replace(/\/+$/, "");
  const kitchenPath = routes.public.kitchen(input.kitchenSlug);

  if (input.localityName && input.localitySlug && input.cityName) {
    const citySlug = slugifyCity(input.cityName);
    const cityPath = routes.public.localityCity(citySlug);
    const localityPath = routes.public.locality(citySlug, input.localitySlug);
    return [
      { name: "Home", path: routes.public.home, url: `${baseUrl}${routes.public.home}` },
      {
        name: "Kitchens",
        path: routes.public.kitchens,
        url: `${baseUrl}${routes.public.kitchens}`,
      },
      { name: input.cityName, path: cityPath, url: `${baseUrl}${cityPath}` },
      { name: input.localityName, path: localityPath, url: `${baseUrl}${localityPath}` },
      { name: input.kitchenName, path: kitchenPath, url: `${baseUrl}${kitchenPath}` },
    ];
  }

  return [
    { name: "Home", path: routes.public.home, url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", path: routes.public.kitchens, url: `${baseUrl}${routes.public.kitchens}` },
    { name: input.kitchenName, path: kitchenPath, url: `${baseUrl}${kitchenPath}` },
  ];
}

function computeKitchenPriceRange(
  schedules: readonly KitchenScheduleView[],
  tiffinPlans: readonly TiffinPlanCardItem[]
): string | undefined {
  const paiseValues: number[] = [];
  for (const schedule of schedules) {
    for (const item of schedule.items) {
      if (item.unitPricePaise > 0) {
        paiseValues.push(item.unitPricePaise);
      }
    }
  }
  for (const plan of tiffinPlans) {
    if (plan.pricePaise > 0 && plan.mealCredits > 0) {
      paiseValues.push(Math.round(plan.pricePaise / plan.mealCredits));
    }
  }
  if (paiseValues.length === 0) {
    return undefined;
  }
  const minPaise = Math.min(...paiseValues);
  const maxPaise = Math.max(...paiseValues);
  return minPaise === maxPaise
    ? formatInrFromPaise(minPaise)
    : `${formatInrFromPaise(minPaise)}–${formatInrFromPaise(maxPaise)}`;
}

/** Builds serialized JSON-LD payloads for an approved kitchen storefront route. */
export function buildKitchenStorefrontJsonLd(input: {
  readonly baseUrl: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly description: string;
  readonly localityName?: string | undefined;
  readonly localitySlug?: string | undefined;
  readonly cityName?: string | undefined;
  readonly stateName?: string | undefined;
  readonly fssaiNumber: string | null;
  readonly coverImageUrl: string | null;
  readonly firstDishPhotoUrl: string | null;
  readonly avgRating: number;
  readonly reviewCount: number;
  readonly schedules: readonly KitchenScheduleView[];
  readonly tiffinPlans?: readonly TiffinPlanCardItem[] | undefined;
}): { readonly itemsJsonLd: readonly string[] } {
  const baseUrl = input.baseUrl.replace(/\/+$/, "");
  const kitchenUrl = `${baseUrl}${routes.public.kitchen(input.kitchenSlug)}`;
  const kitchenId = `${kitchenUrl}#kitchen`;
  const menuId = `${kitchenUrl}#menu`;
  const jsonLdImageUrl = pickSafePublicImageUrl([input.firstDishPhotoUrl, input.coverImageUrl]);
  const tiffinPlans = input.tiffinPlans ?? [];

  const menuJsonLd = buildMenuJsonLdFromSchedules({
    menuId,
    kitchenName: input.kitchenName,
    kitchenUrl,
    schedules: input.schedules,
  });

  const priceRange = computeKitchenPriceRange(input.schedules, tiffinPlans);

  const kitchenJsonLd = buildKitchenJsonLd({
    id: kitchenId,
    name: input.kitchenName,
    description: input.description,
    url: kitchenUrl,
    ...(priceRange ? { priceRange } : {}),
    ...(input.localityName ? { localityName: input.localityName } : {}),
    ...(input.stateName ? { addressRegion: input.stateName } : {}),
    ...(menuJsonLd ? { hasMenuId: menuId } : {}),
    ...(input.fssaiNumber ? { fssaiLicenseNumber: input.fssaiNumber } : {}),
    ...(jsonLdImageUrl ? { imageUrl: jsonLdImageUrl } : {}),
    ...(input.reviewCount > 0 && input.avgRating > 0
      ? { avgRating: input.avgRating, reviewCount: input.reviewCount }
      : {}),
  });

  const breadcrumbItems = buildKitchenBreadcrumbItems({
    baseUrl,
    kitchenSlug: input.kitchenSlug,
    kitchenName: input.kitchenName,
    localityName: input.localityName,
    localitySlug: input.localitySlug,
    cityName: input.cityName,
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(breadcrumbItems);

  const tiffinProductsJsonLd = buildTiffinPlansJsonLd({
    kitchenName: input.kitchenName,
    kitchenUrl,
    ...(jsonLdImageUrl ? { imageUrl: jsonLdImageUrl } : {}),
    plans: tiffinPlans,
  });

  return {
    itemsJsonLd: [
      serializeJsonLd(kitchenJsonLd),
      serializeJsonLd(breadcrumbJsonLd),
      ...(menuJsonLd ? [serializeJsonLd(menuJsonLd)] : []),
      ...tiffinProductsJsonLd.map((product) => serializeJsonLd(product)),
    ],
  };
}
