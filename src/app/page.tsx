// src/app/page.tsx
// Food-first marketplace homepage keeping LandingHero, CravingChipsRail, and TrustStrip static
// while streaming cookie-dependent location/veg/personalization sections inside Suspense fallbacks.
import { ChefHat, UtensilsCrossed } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PendingActionLink } from "@/components/ui/pending-action-link";
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import {
  AsyncDiscoveryPersonalization,
  AsyncHomeReorderBanner,
  AsyncUnserviceableWaitlistCard,
  UnserviceableCardSkeleton,
} from "@/features/discovery/async-discovery-personalization";
import { CravingChipsRail } from "@/features/discovery/craving-chips-rail";
import { DiscoveryPersonalizationProvider } from "@/features/discovery/discovery-personalization-context";
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { HomeKitchenSectionSkeleton } from "@/features/discovery/loading-skeletons";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { resolveDiscoveryKitchensFromCache } from "@/lib/domain/kitchen-discovery";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";
import { buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";

import type { CachedPublicKitchen } from "@/lib/domain/kitchen-discovery";
import type { Metadata } from "next";

type CachedLocality = Awaited<ReturnType<typeof getCachedActiveLocalities>>[number];

/** Builds canonical landing metadata from `brandConfig.seo`. */
export function generateMetadata(): Metadata {
  return buildPageMetadata({
    title: brandConfig.seo.homeTitle,
    description: brandConfig.seo.homeDescription,
    canonicalPath: routes.public.home,
  });
}

async function AsyncHomeReorderBannerGate() {
  const cookieStore = await cookies().catch(() => null);
  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);
  if (!hasAuthCookie) {
    return null;
  }
  return <AsyncHomeReorderBanner />;
}

async function AsyncHomeFeaturedKitchens({
  localities,
  allKitchens,
}: {
  readonly localities: readonly CachedLocality[];
  readonly allKitchens: readonly CachedPublicKitchen[];
}) {
  const [resolvedLocation, cookieStore] = await Promise.all([
    resolveDiscoveryLocation().catch(() => null),
    cookies().catch(() => null),
  ]);

  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const activeLocalityIds = new Set(localities.map((loc) => loc.id));
  const discovery = resolveDiscoveryKitchensFromCache(allKitchens, {
    location: resolvedLocation,
    activeLocalityIds,
    limit: 50,
  });

  const visibleKitchens = vegModeActive
    ? allKitchens.filter((kitchen) => kitchen.isPureVeg)
    : allKitchens;
  const filteredItems = vegModeActive
    ? discovery.items.filter((kitchen) => kitchen.isPureVeg)
    : discovery.items;
  const featuredKitchens = filteredItems.slice(0, 6);

  return (
    <>
      {hasAuthCookie ? (
        <Suspense fallback={null}>
          <AsyncDiscoveryPersonalization />
        </Suspense>
      ) : null}

      <section aria-labelledby="featured-kitchens-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="featured-kitchens-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            {resolvedLocation
              ? `Open & Cooking in ${resolvedLocation.areaLabel}`
              : "Open & Cooking Nearby"}
          </h2>
          {visibleKitchens.length > 0 ? (
            <Link
              href={routes.public.kitchens}
              className="text-primary hover:text-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              See all kitchens →
            </Link>
          ) : null}
        </div>

        {resolvedLocation && discovery.isUnserviceable ? (
          hasAuthCookie ? (
            <Suspense fallback={<UnserviceableCardSkeleton />}>
              <AsyncUnserviceableWaitlistCard
                latitude={resolvedLocation.lat}
                longitude={resolvedLocation.lng}
                areaLabel={resolvedLocation.areaLabel}
                postalCode={resolvedLocation.postalCode}
              />
            </Suspense>
          ) : (
            <UnserviceableAreaCard
              key={buildWaitlistAreaKey(resolvedLocation.areaLabel, resolvedLocation.postalCode)}
              latitude={resolvedLocation.lat}
              longitude={resolvedLocation.lng}
              areaLabel={resolvedLocation.areaLabel}
              postalCode={resolvedLocation.postalCode}
              userEmail={null}
              initialRequested={false}
            />
          )
        ) : featuredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title={vegModeActive ? "No Pure Veg kitchens live yet" : "No kitchens live yet"}
            description={
              vegModeActive
                ? "Turn off Veg Mode in the header to see all nearby home kitchens."
                : "Verified home kitchens in your area will appear here soon."
            }
          />
        ) : (
          <div className="-mx-4 flex snap-x snap-mandatory scrollbar-none gap-3.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {featuredKitchens.map((kitchen, index) => (
              <div
                key={kitchen.id}
                className="w-[82vw] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none"
              >
                <KitchenCard
                  kitchen={toPublicKitchenCardData(kitchen)}
                  priority={index < 2}
                  imageSizes="(max-width: 640px) 320px, (max-width: 1024px) 50vw, 33vw"
                  isFavorited={false}
                  isAuthenticated={false}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

/** Food-first discovery entry prioritizing static hero/chips shell and streamed cookie sections. */
export default async function HomePage() {
  const [localities, allKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const organizationJsonLd = buildOrganizationJsonLd();
  const websiteJsonLd = buildWebsiteJsonLd();
  const baseUrl = getCanonicalSiteUrl();
  const featuredListJsonLd = buildLocalityItemListJsonLd({
    name: `Featured Home Kitchens on ${brandConfig.name}`,
    description: brandConfig.seo.homeDescription,
    url: `${baseUrl}${routes.public.home}`,
    items: allKitchens.slice(0, 6).map((kitchen) => ({
      name: kitchen.displayName,
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    })),
  });
  const headerLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));
  const stripLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
    city: loc.city,
  }));

  return (
    <AuthenticatedMarketplaceShell chromeMode="discovery" localities={headerLocalities}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
      />
      {featuredListJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(featuredListJsonLd) }}
        />
      ) : null}
      <DiscoveryPersonalizationProvider>
        <LandingHero activeKitchenCount={allKitchens.length} />

        <Suspense fallback={null}>
          <AsyncHomeReorderBannerGate />
        </Suspense>

        <CravingChipsRail />

        <Suspense fallback={<HomeKitchenSectionSkeleton />}>
          <AsyncHomeFeaturedKitchens localities={localities} allKitchens={allKitchens} />
        </Suspense>
      </DiscoveryPersonalizationProvider>

      <LandingTrustStrip />

      <section
        aria-labelledby="home-editorial-band-heading"
        className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-5"
      >
        <h2
          id="home-editorial-band-heading"
          className="font-display text-text-primary text-base font-bold sm:text-lg"
        >
          Fresh Home-Cooked Meals &amp; Daily Tiffins Nearby
        </h2>
        <p className="text-text-secondary mt-1.5 text-xs leading-relaxed sm:text-sm">
          {brandConfig.name} connects busy households with FSSAI-registered home chefs cooking
          small-batch breakfast, lunch, and dinner fresh to order. Compare single meals and flexible
          daily tiffin subscriptions by neighbourhood below.
        </p>
      </section>

      <LocalitySeoLinksStrip localities={stripLocalities} />

      <section
        aria-labelledby="partner-callout-heading"
        className="bg-surface ring-border-subtle/60 flex flex-col items-start justify-between gap-4 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 sm:flex-row sm:items-center sm:p-6"
      >
        <div className="space-y-1">
          <h2
            id="partner-callout-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            Cook with {brandConfig.name}
          </h2>
          <p className="text-text-secondary text-sm">
            Share fresh homestyle meals and daily tiffins with neighbours on your own schedule.
          </p>
        </div>
        <Button asChild variant="outline" size="md" className="shrink-0">
          <PendingActionLink href={routes.public.partner}>
            <ChefHat aria-hidden="true" className="size-4" />
            <span>Apply as a Home Chef</span>
          </PendingActionLink>
        </Button>
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
