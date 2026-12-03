// src/app/kitchens/[slug]/kitchen-jsonld.ts
// JSON-LD schema builders for KitchenDetailPage (FoodEstablishment, AggregateRating, Menu, Breadcrumb).
import { routes } from "@/config/routes";
import { pickSafePublicImageUrl } from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { buildMenuJsonLdFromSchedules } from "@/lib/seo/structured-data-hubs";

import type { KitchenScheduleView } from "@/features/discovery/schedule-cart-builder";

/** Builds serialized JSON-LD payloads for an approved kitchen storefront route. */
export function buildKitchenStorefrontJsonLd(input: {
  readonly baseUrl: string;
  readonly kitchenSlug: string;
  readonly kitchenName: string;
  readonly description: string;
  readonly localityName?: string | undefined;
  readonly fssaiNumber: string | null;
  readonly coverImageUrl: string | null;
  readonly firstDishPhotoUrl: string | null;
  readonly avgRating: number;
  readonly reviewCount: number;
  readonly schedules: readonly KitchenScheduleView[];
}): { readonly itemsJsonLd: readonly string[] } {
  const kitchenUrl = `${input.baseUrl}${routes.public.kitchen(input.kitchenSlug)}`;
  const jsonLdImageUrl = pickSafePublicImageUrl([input.firstDishPhotoUrl, input.coverImageUrl]);
  const kitchenJsonLd = buildKitchenJsonLd({
    name: input.kitchenName,
    description: input.description,
    url: kitchenUrl,
    ...(input.localityName ? { localityName: input.localityName } : {}),
    ...(input.fssaiNumber ? { fssaiLicenseNumber: input.fssaiNumber } : {}),
    ...(jsonLdImageUrl ? { imageUrl: jsonLdImageUrl } : {}),
    ...(input.reviewCount > 0 && input.avgRating > 0
      ? { avgRating: input.avgRating, reviewCount: input.reviewCount }
      : {}),
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${input.baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${input.baseUrl}${routes.public.kitchens}` },
    { name: input.kitchenName, url: kitchenUrl },
  ]);
  const menuJsonLd = buildMenuJsonLdFromSchedules({
    kitchenName: input.kitchenName,
    kitchenUrl,
    schedules: input.schedules,
  });

  return {
    itemsJsonLd: [
      serializeJsonLd(kitchenJsonLd),
      serializeJsonLd(breadcrumbJsonLd),
      ...(menuJsonLd ? [serializeJsonLd(menuJsonLd)] : []),
    ],
  };
}
