// src/app/kitchens/page.tsx
// Public home-kitchen directory keeping shell/SEO footer static while streaming filtered cards
// inside Suspense, capping initial SSR render to 15 cards, and isolating off-screen paint.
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
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { KitchenDirectoryLoadMore } from "@/features/discovery/kitchen-directory-load-more";
import {
  INITIAL_DIRECTORY_RENDER_LIMIT,
  buildDirectoryShowMoreUrl,
  buildKitchenDirectoryListing,
  parseDirectoryRenderLimit,
  parseKitchenDirectoryQuery,
} from "@/features/discovery/kitchen-directory-query";
import { KitchenDirectoryResultsSkeleton } from "@/features/discovery/loading-skeletons";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { hasSupabaseAuthCookie } from "@/lib/auth/supabase-cookies";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildKitchensDirectoryMetadata } from "@/lib/seo/metadata";
import { getOptionalSessionUser } from "@/server/auth/session";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";
import { listOptionalUserFavoriteKitchenIds } from "@/server/domains/engagement/favorites.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";

import type { RawKitchensSearchParams } from "@/features/discovery/kitchen-directory-query";
import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";
import type { CachedPublicKitchen } from "@/lib/domain/kitchen-discovery";
import type { Metadata } from "next";

type CachedLocality = Awaited<ReturnType<typeof getCachedActiveLocalities>>[number];

interface KitchensPageProps {
  searchParams: Promise<RawKitchensSearchParams>;
}

/**
 * Generates self-canonical directory metadata on `/kitchens` while setting `noindex`
 * on filtered, searched, paginated, or coordinate-parameterized URLs.
 */
export async function generateMetadata({ searchParams }: KitchensPageProps): Promise<Metadata> {
  return buildKitchensDirectoryMetadata(await searchParams);
}

const EAGER_VIEWPORT_CARDS = 6;

async function AsyncKitchenDirectoryContent({
  searchParams,
  localities,
  headerLocalities,
  cachedKitchens,
}: {
  readonly searchParams: Promise<RawKitchensSearchParams>;
  readonly localities: readonly CachedLocality[];
  readonly headerLocalities: readonly HeaderLocalityOption[];
  readonly cachedKitchens: readonly CachedPublicKitchen[];
}) {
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

  const [resolvedLocation, cookieStore] = await Promise.all([
    resolveDiscoveryLocation(resolvedSearchParams).catch(() => null),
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
  const visibleLimit = parseDirectoryRenderLimit(resolvedSearchParams.show);
  const visibleKitchens = filteredKitchens.slice(0, visibleLimit);
  const nextShowMoreUrl = buildDirectoryShowMoreUrl(
    resolvedSearchParams,
    visibleKitchens.length + INITIAL_DIRECTORY_RENDER_LIMIT
  );

  return (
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
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleKitchens.map((kitchen, index) => {
                const matchedDishLabel =
                  normalizedQuery && !kitchen.displayName.toLowerCase().includes(normalizedQuery)
                    ? (kitchen.searchableDishes.find((dish) =>
                        dish.toLowerCase().includes(normalizedQuery)
                      ) ?? null)
                    : null;
                return (
                  <div
                    key={kitchen.id}
                    className={index >= EAGER_VIEWPORT_CARDS ? "kitchen-card-offscreen" : undefined}
                  >
                    <KitchenCard
                      kitchen={toPublicKitchenCardData(kitchen)}
                      matchedDishLabel={matchedDishLabel}
                      priority={index < 2}
                      isFavorited={favoriteSet.has(kitchen.id)}
                      isAuthenticated={savedSession !== null}
                    />
                  </div>
                );
              })}
            </div>
            <KitchenDirectoryLoadMore
              shownCount={visibleKitchens.length}
              totalCount={filteredKitchens.length}
              batchSize={INITIAL_DIRECTORY_RENDER_LIMIT}
              nextUrl={nextShowMoreUrl}
            />
          </div>
        )}
      </section>
    </DiscoveryPersonalizationProvider>
  );
}

/** Public directory of approved kitchens powered by tagged public catalog caching + Suspense cookie overlays. */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const [localities, cachedKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const headerLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));

  return (
    <AuthenticatedMarketplaceShell chromeMode="discovery" localities={headerLocalities}>
      <header className="space-y-1 pb-3">
        <h1 className="font-display text-text-primary text-xl font-extrabold tracking-tight sm:text-2xl">
          Home Kitchens
        </h1>
        <p className="text-text-secondary text-xs sm:text-sm">
          FSSAI-verified neighbourhood chefs cooking small-batch meals and daily tiffins fresh to
          order.
        </p>
      </header>

      <Suspense fallback={<KitchenDirectoryResultsSkeleton />}>
        <AsyncKitchenDirectoryContent
          searchParams={searchParams}
          localities={localities}
          headerLocalities={headerLocalities}
          cachedKitchens={cachedKitchens}
        />
      </Suspense>

      <LocalitySeoLinksStrip localities={localities} />
    </AuthenticatedMarketplaceShell>
  );
}
