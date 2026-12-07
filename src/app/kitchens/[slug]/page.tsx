// src/app/kitchens/[slug]/page.tsx
// Cookie-free ISR kitchen storefront backed by tagged catalog cache with client-hydrated personalization.
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import {
  buildKitchenBreadcrumbItems,
  buildKitchenStorefrontJsonLd,
} from "@/app/kitchens/[slug]/kitchen-jsonld";
import { getCanonicalSiteUrl } from "@/config/brand";
import { runtimeFallbackDefaults } from "@/config/defaults";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { ClientStorefrontPersonalization } from "@/features/discovery/client-storefront-personalization";
import { DiscoveryPersonalizationProvider } from "@/features/discovery/discovery-personalization-context";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { KitchenReviewsSection } from "@/features/discovery/kitchen-reviews-section";
import { mapKitchenSchedulesToView } from "@/features/discovery/kitchen-schedule-mapper";
import { KitchenStickySubheader } from "@/features/discovery/kitchen-sticky-subheader";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";
import {
  buildKitchenMetaDescription,
  buildPageMetadata,
  pickSafePublicImageUrl,
} from "@/lib/seo/metadata";
import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import {
  getCachedActiveLocalities,
  getCachedKitchenStorefrontBySlug,
  getCachedPublicKitchens,
} from "@/server/cache/catalog-cache";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";

import type { Metadata } from "next";

export const revalidate = 120;

interface KitchenDetailPageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ tab?: string | string[] | undefined }> | undefined;
}

/** Pre-renders active public kitchen storefronts safely when database credentials are present. */
export async function generateStaticParams(): Promise<{ readonly slug: string }[]> {
  try {
    const kitchens = await getCachedPublicKitchens();
    return kitchens.map((k) => ({ slug: k.slug }));
  } catch {
    return [];
  }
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

/** Kitchen storefront and meal ordering route served via ISR with client-hydrated user context. */
export default async function KitchenDetailPage({ params }: KitchenDetailPageProps) {
  const { slug } = await params;

  const [storefront, localities, effectiveConfig] = await Promise.all([
    getStorefront(slug).catch(() => null),
    getLocalities().catch(() => []),
    getEffectiveRuntimeConfig().catch(() => runtimeFallbackDefaults),
  ]);
  if (!storefront) notFound();

  const { kitchen, schedules: schedulesRaw, tiffinPlans, recentReviews = [] } = storefront;
  const locality = localities.find((loc) => loc.id === kitchen.locality_id);
  const baseUrl = getCanonicalSiteUrl();
  const schedules = mapKitchenSchedulesToView(schedulesRaw);
  const firstDishPhotoUrl =
    schedules.flatMap((s) => s.items).find((item) => item.photoUrl)?.photoUrl ?? null;
  const breadcrumbItems = buildKitchenBreadcrumbItems({
    baseUrl,
    kitchenSlug: kitchen.slug,
    kitchenName: kitchen.display_name,
    localityName: locality?.name,
    localitySlug: locality?.slug,
    cityName: locality?.city,
  });
  const { itemsJsonLd } = buildKitchenStorefrontJsonLd({
    baseUrl,
    kitchenSlug: kitchen.slug,
    kitchenName: kitchen.display_name,
    description: kitchen.description,
    localityName: locality?.name,
    localitySlug: locality?.slug,
    cityName: locality?.city,
    stateName: locality?.state_name,
    fssaiNumber: kitchen.fssai_number,
    coverImageUrl: kitchen.cover_image_url,
    firstDishPhotoUrl,
    avgRating: Number(kitchen.avg_rating ?? 0),
    reviewCount: Number(kitchen.review_count ?? 0),
    schedules,
    tiffinPlans,
  });

  const coverPhotoUrl = resolveKitchenPhotoUrl(
    firstDishPhotoUrl ?? kitchen.cover_image_url ?? null,
    kitchen.slug
  );

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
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
        <ClientStorefrontPersonalization kitchenId={kitchen.id} />

        <div className="space-y-2.5 sm:space-y-5">
          <nav
            aria-label="Breadcrumb"
            className="text-text-secondary flex scrollbar-none items-center gap-1 overflow-x-auto text-xs whitespace-nowrap sm:text-sm"
          >
            {breadcrumbItems.map((item, idx) => {
              const isLast = idx === breadcrumbItems.length - 1;
              return (
                <span key={item.path} className="inline-flex shrink-0 items-center gap-1">
                  {idx > 0 ? (
                    <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
                  ) : null}
                  {isLast ? (
                    <span aria-current="page" className="text-text-primary px-1 font-semibold">
                      {item.name}
                    </span>
                  ) : (
                    <Link
                      href={item.path}
                      className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {item.name}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>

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
            kitchenLat={kitchen.latitude}
            kitchenLng={kitchen.longitude}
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
            globalVegMode={false}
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
