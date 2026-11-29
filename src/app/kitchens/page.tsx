// src/app/kitchens/page.tsx
// Public home-kitchen directory supporting GPS/pin PostGIS radius, ?locality=<slug>, ?q=, and ?accepting=1.
import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { loadLocationAwareKitchens } from "@/server/orchestrators/discovery.orchestrator";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Home kitchens directory",
  description: "Browse verified neighbourhood home kitchens, FSSAI credentials, and daily menus.",
  canonicalPath: routes.public.kitchens,
});

interface KitchensPageProps {
  searchParams: Promise<{
    locality?: string | string[] | undefined;
    q?: string | string[] | undefined;
    accepting?: string | string[] | undefined;
    lat?: string | string[] | undefined;
    lng?: string | string[] | undefined;
    browse?: string | string[] | undefined;
  }>;
}

/**
 * Public directory of approved kitchens supporting PostGIS radius matching, locality pills, and search.
 */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolved = await searchParams;
  const localitySlug = readSingleQueryParam(resolved.locality)?.trim() || null;
  const searchQuery = readSingleQueryParam(resolved.q)?.trim() ?? "";
  const acceptingOnly = readSingleQueryParam(resolved.accepting) === "1";

  const [resolvedLocation, session, localities] = await Promise.all([
    resolveDiscoveryLocation(resolved).catch(() => null),
    getOptionalNavigationSession(),
    listActiveLocalities().catch(() => []),
  ]);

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
  const filteredKitchens = discovery.items.filter((kitchen) => {
    if (acceptingOnly && !kitchen.isAcceptingOrders) return false;
    if (!normalizedQuery) return true;
    return (
      kitchen.displayName.toLowerCase().includes(normalizedQuery) ||
      kitchen.description.toLowerCase().includes(normalizedQuery)
    );
  });

  const hasFilters = Boolean(localitySlug || searchQuery || acceptingOnly);

  return (
    <AuthenticatedMarketplaceShell
      activeLocalitySlug={matchedLocality?.slug}
      locationLabel={resolvedLocation?.areaLabel}
    >
      <header className="space-y-2">
        <h1 className="font-display text-text-primary text-[length:var(--text-editorial)] leading-[var(--text-editorial--line-height)] font-bold tracking-[var(--text-editorial--letter-spacing)]">
          Home kitchens directory
        </h1>
        <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base">
          {resolvedLocation
            ? `Showing verified kitchens delivering to ${resolvedLocation.areaLabel}.`
            : "Pick a verified kitchen near you and order fresh slots before cut-off."}
        </p>
      </header>

      <KitchenDirectoryFilters
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeLocalitySlug={matchedLocality?.slug ?? null}
        searchQuery={searchQuery}
        acceptingOnly={acceptingOnly}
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
            latitude={resolvedLocation.lat}
            longitude={resolvedLocation.lng}
            areaLabel={resolvedLocation.areaLabel}
            postalCode={resolvedLocation.postalCode}
            userEmail={session?.email ?? null}
          />
        ) : filteredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="No kitchens found"
            description={
              hasFilters
                ? "No approved kitchens matched your current search or filters."
                : "No approved kitchens are currently published."
            }
            action={
              hasFilters ? (
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.kitchens}>Reset All Filters</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredKitchens.map((kitchen) => (
              <KitchenCard key={kitchen.id} kitchen={kitchen} />
            ))}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
