// src/app/kitchens/page.tsx
// Public home-kitchen directory supporting PostGIS radius, Pure Veg Mode, ?verified=1, ?locality=<slug>,
// ?q=, ?accepting=1, ?veg=1, ?diet=pure_veg, ?slot=breakfast|lunch|dinner, ?tiffin=1, and ?sort=open_first|nearest.
import { UtensilsCrossed } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { hasUserRequestedLocationWaitlist } from "@/server/domains/location/location.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import {
  filterAndSortDiscoveryKitchens,
  loadLocationAwareKitchens,
} from "@/server/orchestrators/discovery.orchestrator";

import type { KitchenDirectorySortBy } from "@/server/orchestrators/discovery.orchestrator";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Home Kitchens",
  description: "Fresh home-cooked meals and daily tiffins from verified kitchens near you.",
  canonicalPath: routes.public.kitchens,
});

interface KitchensPageProps {
  searchParams: Promise<{
    locality?: string | string[] | undefined;
    q?: string | string[] | undefined;
    accepting?: string | string[] | undefined;
    verified?: string | string[] | undefined;
    veg?: string | string[] | undefined;
    lat?: string | string[] | undefined;
    lng?: string | string[] | undefined;
    browse?: string | string[] | undefined;
    diet?: string | string[] | undefined;
    slot?: string | string[] | undefined;
    tiffin?: string | string[] | undefined;
    sort?: string | string[] | undefined;
  }>;
}

function parseSortParam(
  raw: string | undefined,
  hasCoordinates: boolean
): KitchenDirectorySortBy | null {
  if (raw === "open_first" || raw === "price_asc") return raw;
  if (raw === "nearest" && hasCoordinates) return "nearest";
  return null;
}

/**
 * Public directory of approved kitchens supporting PostGIS radius, verified/veg/slot/tiffin filters, and dish search.
 */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolved = await searchParams;
  const localitySlug = readSingleQueryParam(resolved.locality)?.trim() || null;
  const searchQuery = readSingleQueryParam(resolved.q)?.trim() ?? "";
  const acceptingOnly = readSingleQueryParam(resolved.accepting) === "1";
  const verifiedOnly = readSingleQueryParam(resolved.verified) === "1";
  const vegFromUrl =
    readSingleQueryParam(resolved.veg) === "1" ||
    readSingleQueryParam(resolved.diet) === "pure_veg";
  const slotRaw = readSingleQueryParam(resolved.slot);
  const slotFilter =
    slotRaw === "breakfast" || slotRaw === "lunch" || slotRaw === "dinner" ? slotRaw : null;
  const tiffinOnly = readSingleQueryParam(resolved.tiffin) === "1";

  const [resolvedLocation, session, localities, cookieStore] = await Promise.all([
    resolveDiscoveryLocation(resolved).catch(() => null),
    getOptionalNavigationSession(),
    listActiveLocalities().catch(() => []),
    cookies().catch(() => null),
  ]);
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const sortBy = parseSortParam(readSingleQueryParam(resolved.sort), Boolean(resolvedLocation));

  const matchedLocality =
    !resolvedLocation && localitySlug
      ? localities.find((loc) => loc.slug === localitySlug)
      : undefined;
  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));

  const discovery =
    !resolvedLocation && localitySlug && !matchedLocality
      ? { items: [], isRadiusFiltered: false, isUnserviceable: false }
      : await loadLocationAwareKitchens({
          location: resolvedLocation,
          localityId: matchedLocality?.id,
          localityNameById: localityById,
          limit: 50,
        }).catch(() => ({ items: [], isRadiusFiltered: false, isUnserviceable: false }));

  const normalizedQuery = searchQuery.toLowerCase();
  const filteredKitchens = filterAndSortDiscoveryKitchens(discovery.items, {
    searchQuery,
    acceptingOnly,
    verifiedOnly,
    pureVegOnly: vegModeActive || vegFromUrl,
    slotFilter,
    tiffinOnly,
    sortBy,
    hasCoordinates: Boolean(resolvedLocation),
  });

  const hasFilters = Boolean(
    localitySlug ||
    searchQuery ||
    acceptingOnly ||
    verifiedOnly ||
    vegFromUrl ||
    vegModeActive ||
    slotFilter ||
    tiffinOnly ||
    sortBy
  );
  const hasWaitlistRequest =
    resolvedLocation && discovery.isUnserviceable && session
      ? await hasUserRequestedLocationWaitlist({
          areaLabel: resolvedLocation.areaLabel,
          postalCode: resolvedLocation.postalCode,
        }).catch(() => false)
      : false;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="discovery"
      activeLocalitySlug={matchedLocality?.slug}
      locationLabel={resolvedLocation?.areaLabel}
      initialSearchQuery={searchQuery}
    >
      <h1 className="sr-only">Home Kitchens</h1>

      <KitchenDirectoryFilters
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeLocalitySlug={matchedLocality?.slug ?? null}
        searchQuery={searchQuery}
        acceptingOnly={acceptingOnly}
        verifiedOnly={verifiedOnly}
        vegOnly={vegFromUrl}
        initialVegMode={vegModeActive}
        slotFilter={slotFilter}
        tiffinOnly={tiffinOnly}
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
          <UnserviceableAreaCard
            key={buildWaitlistAreaKey(resolvedLocation.areaLabel, resolvedLocation.postalCode)}
            latitude={resolvedLocation.lat}
            longitude={resolvedLocation.lng}
            areaLabel={resolvedLocation.areaLabel}
            postalCode={resolvedLocation.postalCode}
            userEmail={session?.email ?? null}
            initialRequested={hasWaitlistRequest}
          />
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
            {filteredKitchens.map((kitchen) => {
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
                />
              );
            })}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
