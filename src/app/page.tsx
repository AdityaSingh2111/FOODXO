// src/app/page.tsx
// Public marketplace landing page wired to brandConfig, PostGIS radius discovery, Pure Veg Mode, and active localities.
import { MapPin, UtensilsCrossed } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingHowItWorks } from "@/features/discovery/landing-how-it-works";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildOrganizationJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { loadLocationAwareKitchens } from "@/server/orchestrators/discovery.orchestrator";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

/**
 * Builds canonical landing metadata from `brandConfig.seo`.
 */
export function generateMetadata(): Metadata {
  return buildPageMetadata({
    title: brandConfig.seo.defaultTitle,
    description: brandConfig.seo.defaultDescription,
    canonicalPath: routes.public.home,
  });
}

/**
 * Public discovery entry showcasing editorial hero, trust strip, localities, and radius-sorted kitchens.
 */
export default async function HomePage() {
  const [resolvedLocation, session, localities, allKitchens, cookieStore] = await Promise.all([
    resolveDiscoveryLocation().catch(() => null),
    getOptionalNavigationSession(),
    listActiveLocalities().catch(() => []),
    listPublicKitchens().catch(() => []),
    cookies().catch(() => null),
  ]);
  const vegModeActive = parseVegModeCookie(cookieStore?.get(VEG_MODE_COOKIE_NAME)?.value);
  const visibleKitchens = vegModeActive
    ? allKitchens.filter((kitchen) => kitchen.is_pure_veg)
    : allKitchens;

  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));
  const kitchenCountByLocality = new Map<string, number>();
  for (const kitchen of visibleKitchens) {
    kitchenCountByLocality.set(
      kitchen.locality_id,
      (kitchenCountByLocality.get(kitchen.locality_id) ?? 0) + 1
    );
  }

  const discovery = await loadLocationAwareKitchens({
    location: resolvedLocation,
    localityNameById: localityById,
    limit: vegModeActive ? 30 : 6,
  }).catch(() => ({ items: [], isRadiusFiltered: false, isUnserviceable: false }));

  const filteredItems = vegModeActive
    ? discovery.items.filter((kitchen) => kitchen.isPureVeg)
    : discovery.items;
  const featuredKitchens = filteredItems.slice(0, 6);
  const organizationJsonLd = buildOrganizationJsonLd();

  return (
    <AuthenticatedMarketplaceShell locationLabel={resolvedLocation?.areaLabel}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd) }}
      />
      <LandingHero
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeKitchenCount={visibleKitchens.length}
        activeLocalitySlug={null}
      />

      <LandingTrustStrip />

      <LandingHowItWorks />

      <section aria-labelledby="localities-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="localities-heading" className="font-display text-text-primary text-xl font-bold">
            Active localities
          </h2>
        </div>

        {localities.length === 0 ? (
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="Localities launching soon"
            description="No active delivery areas are live yet. Check back soon."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {localities.map((locality) => {
              const count = kitchenCountByLocality.get(locality.id) ?? 0;
              return (
                <Card key={locality.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base">{locality.name}</CardTitle>
                      <Badge variant="neutral" className="tabular-nums-currency">
                        {count} {count === 1 ? "kitchen" : "kitchens"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-3">
                    <span className="text-text-secondary text-sm">
                      {locality.city}, {locality.state_name}
                    </span>
                    <Button asChild variant="outline" size="md">
                      <Link
                        href={`${routes.public.kitchens}?locality=${encodeURIComponent(locality.slug)}`}
                      >
                        Explore
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="featured-kitchens-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="featured-kitchens-heading"
            className="font-display text-text-primary text-xl font-bold"
          >
            {resolvedLocation ? `Kitchens near ${resolvedLocation.areaLabel}` : "Featured kitchens"}
          </h2>
          {visibleKitchens.length > 0 ? (
            <Button asChild variant="ghost" size="md">
              <Link href={routes.public.kitchens}>View all kitchens</Link>
            </Button>
          ) : null}
        </div>

        {resolvedLocation && discovery.isUnserviceable ? (
          <UnserviceableAreaCard
            latitude={resolvedLocation.lat}
            longitude={resolvedLocation.lng}
            areaLabel={resolvedLocation.areaLabel}
            postalCode={resolvedLocation.postalCode}
            userEmail={session?.email ?? null}
          />
        ) : featuredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title={vegModeActive ? "No Pure Veg kitchens live yet" : "No kitchens live yet"}
            description={
              vegModeActive
                ? "Turn off Veg Mode in the header to explore all verified home kitchens."
                : "Verified home chefs in your area will appear here shortly."
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredKitchens.map((kitchen) => (
              <KitchenCard key={kitchen.id} kitchen={kitchen} />
            ))}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
