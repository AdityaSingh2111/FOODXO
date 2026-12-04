// src/app/kitchens/[slug]/page.tsx
// Public kitchen storefront backed by tagged unstable_cache with FoodEstablishment, Menu & Breadcrumb JSON-LD.
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";

import { buildKitchenStorefrontJsonLd } from "@/app/kitchens/[slug]/kitchen-jsonld";
import { getCanonicalSiteUrl } from "@/config/brand";
import { runtimeFallbackDefaults } from "@/config/defaults";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { AsyncStorefrontPersonalization } from "@/features/discovery/async-discovery-personalization";
import { DiscoveryPersonalizationProvider } from "@/features/discovery/discovery-personalization-context";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { KitchenReviewsSection } from "@/features/discovery/kitchen-reviews-section";
import { mapKitchenSchedulesToView } from "@/features/discovery/kitchen-schedule-mapper";
import { KitchenStickySubheader } from "@/features/discovery/kitchen-sticky-subheader";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { computeHaversineKm } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import {
  buildKitchenMetaDescription,
  buildPageMetadata,
  pickSafePublicImageUrl,
} from "@/lib/seo/metadata";
import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import {
  getCachedActiveLocalities,
  getCachedKitchenStorefrontBySlug,
} from "@/server/cache/catalog-cache";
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

/** Kitchen storefront and meal ordering route combining tagged catalog caching with streamed personalization. */
export default async function KitchenDetailPage({ params, searchParams }: KitchenDetailPageProps) {
  const [{ slug }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const initialTab: "single-meals" | "tiffin-plans" =
    readSingleQueryParam(resolvedSearchParams.tab) === "plans" ? "tiffin-plans" : "single-meals";

  const [storefront, cookieStore, resolvedLocation, localities, effectiveConfig] =
    await Promise.all([
      getStorefront(slug).catch(() => null),
      cookies().catch(() => null),
      resolveDiscoveryLocation().catch(() => null),
      getLocalities().catch(() => []),
      getEffectiveRuntimeConfig().catch(() => runtimeFallbackDefaults),
    ]);
  if (!storefront) notFound();

  const { kitchen, schedules: schedulesRaw, tiffinPlans, recentReviews = [] } = storefront;
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);

  const locality = localities.find((loc) => loc.id === kitchen.locality_id);
  const baseUrl = getCanonicalSiteUrl();
  const schedules = mapKitchenSchedulesToView(schedulesRaw);
  const firstDishPhotoUrl =
    schedules.flatMap((s) => s.items).find((item) => item.photoUrl)?.photoUrl ?? null;
  const { itemsJsonLd } = buildKitchenStorefrontJsonLd({
    baseUrl,
    kitchenSlug: kitchen.slug,
    kitchenName: kitchen.display_name,
    description: kitchen.description,
    localityName: locality?.name,
    fssaiNumber: kitchen.fssai_number,
    coverImageUrl: kitchen.cover_image_url,
    firstDishPhotoUrl,
    avgRating: Number(kitchen.avg_rating ?? 0),
    reviewCount: Number(kitchen.review_count ?? 0),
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
      {itemsJsonLd.map((rawJson, idx) => (
        <script
          key={idx}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: rawJson }}
        />
      ))}

      <KitchenStickySubheader
        kitchenName={kitchen.display_name}
        isAcceptingOrders={kitchen.is_accepting_orders}
        kitchenSlug={kitchen.slug}
        baseUrl={baseUrl}
      />

      <DiscoveryPersonalizationProvider>
        {hasAuthCookie ? (
          <Suspense fallback={null}>
            <AsyncStorefrontPersonalization
              kitchenId={kitchen.id}
              ownerProfileId={kitchen.owner_profile_id}
            />
          </Suspense>
        ) : null}

        <div className="space-y-2.5 sm:space-y-5">
          <KitchenCoverHeader
            kitchenId={kitchen.id}
            isAuthenticated={false}
            isFavorited={false}
            kitchenName={kitchen.display_name}
            kitchenSlug={kitchen.slug}
            description={kitchen.description}
            isAcceptingOrders={kitchen.is_accepting_orders}
            isPureVeg={kitchen.is_pure_veg}
            isVerifiedChef={Boolean(kitchen.is_verified_chef)}
            fssaiNumber={kitchen.fssai_number}
            localityName={locality?.name}
            distanceKm={distanceKm}
            avgRating={Number(kitchen.avg_rating ?? 0)}
            reviewCount={Number(kitchen.review_count ?? 0)}
            reliabilityScore={
              kitchen.reliability_score != null ? Number(kitchen.reliability_score) : null
            }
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
            addresses={[]}
            kitchenLocalityId={kitchen.locality_id}
            isAuthenticated={false}
            defaultStartDate={getIstDateIso(1)}
            maxStartDate={getIstDateIso(60)}
            kitchenPhotoUrl={kitchen.cover_image_url}
            isVerifiedChef={Boolean(kitchen.is_verified_chef)}
            initialTab={initialTab}
          />

          <KitchenReviewsSection
            avgRating={Number(kitchen.avg_rating ?? 0)}
            reviewCount={Number(kitchen.review_count ?? 0)}
            reliabilityScore={
              kitchen.reliability_score != null ? Number(kitchen.reliability_score) : null
            }
            reviews={recentReviews}
            canChefReply={false}
          />
        </div>
      </DiscoveryPersonalizationProvider>
    </AuthenticatedMarketplaceShell>
  );
}
