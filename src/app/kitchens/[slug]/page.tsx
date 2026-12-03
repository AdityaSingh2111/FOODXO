// src/app/kitchens/[slug]/page.tsx
// Public kitchen storefront backed by tagged unstable_cache with FoodEstablishment, Menu & Breadcrumb JSON-LD.
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getCanonicalSiteUrl } from "@/config/brand";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { mapKitchenSchedulesToView } from "@/features/discovery/kitchen-schedule-mapper";
import { KitchenStickySubheader } from "@/features/discovery/kitchen-sticky-subheader";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { computeHaversineKm } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import {
  buildKitchenMetaDescription,
  buildPageMetadata,
  pickSafePublicImageUrl,
} from "@/lib/seo/metadata";
import {
  buildBreadcrumbJsonLd,
  buildKitchenJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { buildMenuJsonLdFromSchedules } from "@/lib/seo/structured-data-hubs";
import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import { getOptionalSessionUser } from "@/server/auth/session";
import {
  getCachedActiveLocalities,
  getCachedKitchenStorefrontBySlug,
} from "@/server/cache/catalog-cache";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";

import type { Metadata } from "next";

interface KitchenDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] | undefined }>;
}

function getIstDateIso(daysAhead: number): string {
  return addDaysToIsoDate(getIstDateString(), daysAhead);
}

const getStorefront = cache((slug: string) =>
  getCachedKitchenStorefrontBySlug(slug, getIstDateString())
);
const getLocalities = cache(() => getCachedActiveLocalities());

export async function generateMetadata({
  params,
}: Pick<KitchenDetailPageProps, "params">): Promise<Metadata> {
  const { slug } = await params;

  try {
    const [storefront, localities] = await Promise.all([
      getStorefront(slug),
      getLocalities().catch(() => []),
    ]);
    if (!storefront) throw new Error("NOT_FOUND");

    const { kitchen, schedules } = storefront;
    const localityName = localities.find((loc) => loc.id === kitchen.locality_id)?.name;
    const firstDishPhoto = schedules
      .flatMap((s) => s.menu_schedule_items)
      .find((item) => item.menu_items?.is_active && Boolean(item.menu_items?.photo_url))
      ?.menu_items?.photo_url;
    const ogImageUrl = pickSafePublicImageUrl([firstDishPhoto, kitchen.cover_image_url]);

    return buildPageMetadata({
      title: kitchen.display_name,
      description: buildKitchenMetaDescription({
        description: kitchen.description,
        isPureVeg: kitchen.is_pure_veg,
        localityName,
      }),
      canonicalPath: routes.public.kitchen(kitchen.slug),
      ...(ogImageUrl ? { imageUrl: ogImageUrl } : {}),
      imageAlt: kitchen.display_name,
    });
  } catch {
    return buildPageMetadata({
      title: "Kitchen not found",
      description: "The requested home kitchen could not be found.",
      canonicalPath: routes.public.kitchens,
      noIndex: true,
    });
  }
}

/** Kitchen storefront and meal ordering route combining tagged catalog caching with user cart/diet overlays. */
export default async function KitchenDetailPage({ params, searchParams }: KitchenDetailPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const initialTab: "single-meals" | "tiffin-plans" =
    readSingleQueryParam(resolvedSearchParams.tab) === "plans" ? "tiffin-plans" : "single-meals";

  const storefront = await getStorefront(slug).catch(() => null);
  if (!storefront) notFound();

  const { kitchen, schedules: schedulesRaw, tiffinPlans } = storefront;
  const [sessionUser, cookieStore, resolvedLocation, localities, effectiveConfig] =
    await Promise.all([
      getOptionalSessionUser(),
      cookies().catch(() => null),
      resolveDiscoveryLocation().catch(() => null),
      getLocalities().catch(() => []),
      getEffectiveRuntimeConfig(),
    ]);
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const rawAddresses = sessionUser ? await listCurrentUserAddresses() : [];
  const customerAddresses = rawAddresses.map((a) => ({
    id: a.id,
    label: a.label,
    line1: a.line1,
    pincode: a.pincode,
    isDefault: a.is_default,
  }));

  const locality = localities.find((loc) => loc.id === kitchen.locality_id);
  const baseUrl = getCanonicalSiteUrl();
  const kitchenUrl = `${baseUrl}${routes.public.kitchen(kitchen.slug)}`;
  const schedules = mapKitchenSchedulesToView(schedulesRaw);
  const firstDishPhotoUrl =
    schedules.flatMap((s) => s.items).find((item) => item.photoUrl)?.photoUrl ?? null;
  const jsonLdImageUrl = pickSafePublicImageUrl([firstDishPhotoUrl, kitchen.cover_image_url]);

  const kitchenJsonLd = buildKitchenJsonLd({
    name: kitchen.display_name,
    description: kitchen.description,
    url: kitchenUrl,
    ...(locality ? { localityName: locality.name } : {}),
    ...(kitchen.fssai_number ? { fssaiLicenseNumber: kitchen.fssai_number } : {}),
    ...(jsonLdImageUrl ? { imageUrl: jsonLdImageUrl } : {}),
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
    { name: kitchen.display_name, url: kitchenUrl },
  ]);
  const menuJsonLd = buildMenuJsonLdFromSchedules({
    kitchenName: kitchen.display_name,
    kitchenUrl,
    schedules,
  });

  const coverPhotoUrl = resolveKitchenPhotoUrl(
    firstDishPhotoUrl ?? kitchen.cover_image_url ?? null,
    kitchen.slug
  );
  const distanceKm =
    resolvedLocation && kitchen.latitude !== null && kitchen.longitude !== null
      ? computeHaversineKm(
          resolvedLocation.lat,
          resolvedLocation.lng,
          kitchen.latitude,
          kitchen.longitude
        )
      : null;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="transactional"
      mobileHeader={false}
      hasStickyActionBar
      localities={localities.map((l) => ({ id: l.id, slug: l.slug, name: l.name }))}
      activeLocalitySlug={locality?.slug}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(kitchenJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {menuJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(menuJsonLd) }}
        />
      ) : null}

      <KitchenStickySubheader
        kitchenName={kitchen.display_name}
        isAcceptingOrders={kitchen.is_accepting_orders}
        kitchenSlug={kitchen.slug}
        baseUrl={baseUrl}
      />

      <div className="space-y-2.5 sm:space-y-5">
        <KitchenCoverHeader
          kitchenName={kitchen.display_name}
          kitchenSlug={kitchen.slug}
          description={kitchen.description}
          isAcceptingOrders={kitchen.is_accepting_orders}
          isPureVeg={kitchen.is_pure_veg}
          isVerifiedChef={Boolean(kitchen.is_verified_chef)}
          fssaiNumber={kitchen.fssai_number}
          localityName={locality?.name}
          distanceKm={distanceKm}
          coverPhotoUrl={coverPhotoUrl}
          kitchenPhotoUrl={kitchen.cover_image_url}
          baseUrl={baseUrl}
        />

        <KitchenStorefrontTabs
          kitchenId={kitchen.id}
          kitchenSlug={kitchen.slug}
          kitchenName={kitchen.display_name}
          isAcceptingOrders={kitchen.is_accepting_orders}
          isPureVegKitchen={kitchen.is_pure_veg}
          globalVegMode={vegModeActive}
          schedules={schedules}
          minOrderPaise={effectiveConfig.minOrderPaise}
          freeDeliveryThresholdPaise={effectiveConfig.freeDeliveryThresholdPaise}
          tiffinPlans={tiffinPlans}
          addresses={customerAddresses}
          isAuthenticated={sessionUser !== null}
          defaultStartDate={getIstDateIso(1)}
          maxStartDate={getIstDateIso(60)}
          kitchenPhotoUrl={kitchen.cover_image_url}
          isVerifiedChef={Boolean(kitchen.is_verified_chef)}
          initialTab={initialTab}
        />
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
