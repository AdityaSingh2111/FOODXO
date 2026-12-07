// src/app/kitchens/page.tsx
// Public home-kitchen directory served from tagged unstable_cache with user cookie overlays and SEO hub links.
import { UtensilsCrossed } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { routes } from "@/config/routes";
import {
  AsyncDiscoveryPersonalization,
  AsyncUnserviceableWaitlistCard,
  UnserviceableCardSkeleton,
} from "@/features/discovery/async-discovery-personalization";
import { DiscoveryPersonalizationProvider } from "@/features/discovery/discovery-personalization-context";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import {
  buildKitchenDirectoryListing,
  parseKitchenDirectoryQuery,
} from "@/features/discovery/kitchen-directory-query";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getOptionalSessionUser } from "@/server/auth/session";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";
import { listOptionalUserFavoriteKitchenIds } from "@/server/domains/engagement/favorites.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";

import type { RawKitchensSearchParams } from "@/features/discovery/kitchen-directory-query";
import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Home Kitchens",
  description: "Fresh home-cooked meals and daily tiffins from verified kitchens near you.",
  canonicalPath: routes.public.kitchens,
});

interface KitchensPageProps {
  searchParams: Promise<RawKitchensSearchParams>;
}

/** Public directory of approved kitchens powered by tagged public catalog caching + user overlays. */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolvedSearchParams = await searchParams;
  const query = parseKitchenDirectoryQuery(resolvedSearchParams);
  const {
    searchQuery,
    acceptingOnly,
    verifiedOnly,
    vegFromUrl,
    slotFilter,
    tiffinOnly,
    savedOnly,
  } = query;

  const [resolvedLocation, localities, cachedKitchens, cookieStore] = await Promise.all([
    resolveDiscoveryLocation(resolvedSearchParams).catch(() => null),
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
    cookies().catch(() => null),
  ]);
  const hasAuthCookie = hasSupabaseAuthCookie(cookieStore?.getAll() ?? []);

  // Only block directory results on favorite lookup when filtering strictly by `?saved=1`.
  const [savedSession, savedFavoriteIds] =
    savedOnly && hasAuthCookie
      ? await Promise.all([
          getOptionalSessionUser().catch(() => null),
          listOptionalUserFavoriteKitchenIds().catch(() => []),
        ])
      : [null, []];
  const favoriteSet = new Set(savedFavoriteIds);

  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const { sortBy, matchedLocality, discovery, filteredKitchens, hasFilters } =
    buildKitchenDirectoryListing({
      query,
      resolvedLocation,
      localities,
      cachedKitchens,
      vegModeActive,
      favoriteSet,
    });
  const normalizedQuery = searchQuery.toLowerCase();
  const headerLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="discovery"
      localities={headerLocalities}
      activeLocalitySlug={matchedLocality?.slug}
      locationLabel={resolvedLocation?.areaLabel}
      initialSearchQuery={searchQuery}
    >
      <h1 className="sr-only">Home Kitchens</h1>

      <DiscoveryPersonalizationProvider
        initialState={
          savedOnly
            ? {
                hydrated: true,
                isAuthenticated: savedSession !== null,
                favoriteKitchenIds: savedFavoriteIds,
              }
            : undefined
        }
      >
        {!savedOnly && hasAuthCookie ? (
          <Suspense fallback={null}>
            <AsyncDiscoveryPersonalization />
          </Suspense>
        ) : null}

        <KitchenDirectoryFilters
          localities={headerLocalities}
          activeLocalitySlug={matchedLocality?.slug ?? null}
          searchQuery={searchQuery}
          acceptingOnly={acceptingOnly}
          verifiedOnly={verifiedOnly}
          vegOnly={vegFromUrl}
          initialVegMode={vegModeActive}
          slotFilter={slotFilter}
          tiffinOnly={tiffinOnly}
          savedOnly={savedOnly}
          showSavedFilter={savedSession !== null}
          sortBy={sortBy}
          matchedCount={filteredKitchens.length}
          activeLat={resolvedLocation?.lat ?? null}
          activeLng={resolvedLocation?.lng ?? null}
        />

        <section aria-labelledby="kitchen-directory-results-heading">
          <h2 id="kitchen-directory-results-heading" className="sr-only">
            Matching home kitchens
          </h2>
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
          ) : filteredKitchens.length === 0 ? (
            <EmptyState
              icon={<UtensilsCrossed className="size-5" />}
              title="No kitchens found"
              description={
                hasFilters
                  ? "Try clearing a filter or searching another dish."
                  : "Verified home kitchens in your area will appear here soon."
              }
              action={
                hasFilters ? (
                  <Button asChild variant="outline" size="md">
                    <Link href={routes.public.kitchens}>Clear</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredKitchens.map((kitchen, index) => {
                const matchedDishLabel =
                  normalizedQuery && !kitchen.displayName.toLowerCase().includes(normalizedQuery)
                    ? (kitchen.searchableDishes.find((dish) =>
                        dish.toLowerCase().includes(normalizedQuery)
                      ) ?? null)
                    : null;
                return (
                  <KitchenCard
                    key={kitchen.id}
                    kitchen={kitchen}
                    matchedDishLabel={matchedDishLabel}
                    priority={index < 2}
                    isFavorited={favoriteSet.has(kitchen.id)}
                    isAuthenticated={savedSession !== null}
                  />
                );
              })}
            </div>
          )}
        </section>
      </DiscoveryPersonalizationProvider>

      <LocalitySeoLinksStrip localities={localities} />
    </AuthenticatedMarketplaceShell>
  );
}
