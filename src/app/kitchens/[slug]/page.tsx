// src/app/kitchens/[slug]/page.tsx
// Public kitchen detail page with culinary cover banner, tight metadata, and portion cart builder.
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
import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import { getOptionalSessionUser } from "@/server/auth/session";
import { listPublishedKitchenSchedulesWithItems } from "@/server/domains/catalog/catalog.service";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import { getActiveKitchenBySlug } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import { listKitchenTiffinPlans } from "@/server/domains/subscriptions/subscriptions.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

interface KitchenDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] | undefined }>;
}

function getIstDateIso(daysAhead: number): string {
  return addDaysToIsoDate(getIstDateString(), daysAhead);
}

const getCachedKitchen = cache((slug: string) => getActiveKitchenBySlug(slug));
const getCachedSchedules = cache((kitchenId: string) =>
  listPublishedKitchenSchedulesWithItems(kitchenId)
);
const getCachedLocalities = cache(() => listActiveLocalities());

export async function generateMetadata({
  params,
}: Pick<KitchenDetailPageProps, "params">): Promise<Metadata> {
  const { slug } = await params;

  try {
    const kitchen = await getCachedKitchen(slug);
    const [schedulesRaw, localities] = await Promise.all([
      getCachedSchedules(kitchen.id).catch(() => []),
      getCachedLocalities().catch(() => []),
    ]);
    const localityName = localities.find((loc) => loc.id === kitchen.locality_id)?.name;
    const firstDishPhoto = schedulesRaw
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

/**
 * Kitchen detail & daily meal schedule ordering route with structured Schema.org metadata.
 */
export default async function KitchenDetailPage({ params, searchParams }: KitchenDetailPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const tabParam = readSingleQueryParam(resolvedSearchParams.tab);
  const initialTab: "single-meals" | "tiffin-plans" =
    tabParam === "plans" ? "tiffin-plans" : "single-meals";

  let kitchen: Awaited<ReturnType<typeof getActiveKitchenBySlug>>;
  try {
    kitchen = await getCachedKitchen(slug);
  } catch {
    notFound();
  }

  const [sessionUser, cookieStore, resolvedLocation] = await Promise.all([
    getOptionalSessionUser(),
    cookies().catch(() => null),
    resolveDiscoveryLocation().catch(() => null),
  ]);
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);

  const [schedulesRaw, localities, effectiveConfig, tiffinPlans, rawAddresses] = await Promise.all([
    getCachedSchedules(kitchen.id),
    getCachedLocalities(),
    getEffectiveRuntimeConfig(),
    listKitchenTiffinPlans(kitchen.id),
    sessionUser ? listCurrentUserAddresses() : Promise.resolve([]),
  ]);
  const customerAddresses = rawAddresses.map((a) => ({
    id: a.id,
    label: a.label,
    line1: a.line1,
    pincode: a.pincode,
    isDefault: a.is_default,
  }));

  const locality = localities.find((loc) => loc.id === kitchen.locality_id);
  const baseUrl = getCanonicalSiteUrl();
  const schedules = mapKitchenSchedulesToView(schedulesRaw);
  const firstDishPhotoUrl =
    schedules.flatMap((s) => s.items).find((item) => item.photoUrl)?.photoUrl ?? null;
  const jsonLdImageUrl = pickSafePublicImageUrl([firstDishPhotoUrl, kitchen.cover_image_url]);

  const kitchenJsonLd = buildKitchenJsonLd({
    name: kitchen.display_name,
    description: kitchen.description,
    url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    ...(locality ? { localityName: locality.name } : {}),
    ...(kitchen.fssai_number ? { fssaiLicenseNumber: kitchen.fssai_number } : {}),
    ...(jsonLdImageUrl ? { imageUrl: jsonLdImageUrl } : {}),
  });

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
    { name: kitchen.display_name, url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}` },
  ]);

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
