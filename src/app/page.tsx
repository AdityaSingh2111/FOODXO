// src/app/page.tsx
// Food-first marketplace homepage surfacing craving chips and live kitchens ahead of trust/partner sections.
import { ChefHat, UtensilsCrossed } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { CravingChipsRail } from "@/features/discovery/craving-chips-rail";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingHowItWorks } from "@/features/discovery/landing-how-it-works";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { UnserviceableAreaCard } from "@/features/location/unserviceable-area-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildWaitlistAreaKey } from "@/lib/location/location-cookie";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie } from "@/lib/preferences/veg-mode-cookie";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildOrganizationJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { getOptionalNavigationSession } from "@/server/auth/session";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";
import { hasUserRequestedLocationWaitlist } from "@/server/domains/location/location.service";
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
 * Food-first discovery entry prioritizing compact hero, craving chips, and live home kitchens.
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
  const hasWaitlistRequest =
    resolvedLocation && discovery.isUnserviceable && session
      ? await hasUserRequestedLocationWaitlist({
          areaLabel: resolvedLocation.areaLabel,
          postalCode: resolvedLocation.postalCode,
        }).catch(() => false)
      : false;

  return (
    <AuthenticatedMarketplaceShell locationLabel={resolvedLocation?.areaLabel}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd) }}
      />
      <LandingHero
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeKitchenCount={visibleKitchens.length}
      />

      <CravingChipsRail />

      <section aria-labelledby="featured-kitchens-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="featured-kitchens-heading"
            className="font-display text-text-primary text-xl font-bold"
          >
            {resolvedLocation
              ? `Kitchens near ${resolvedLocation.areaLabel}`
              : "Popular home kitchens"}
          </h2>
          {visibleKitchens.length > 0 ? (
            <Button asChild variant="ghost" size="md">
              <Link href={routes.public.kitchens}>See all</Link>
            </Button>
          ) : null}
        </div>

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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredKitchens.map((kitchen) => (
              <KitchenCard key={kitchen.id} kitchen={kitchen} />
            ))}
          </div>
        )}
      </section>

      <LandingTrustStrip />

      <LandingHowItWorks />

      <section
        aria-labelledby="partner-callout-heading"
        className="border-border-subtle bg-surface flex flex-col items-start justify-between gap-4 rounded-[var(--card-radius)] border p-5 sm:flex-row sm:items-center sm:p-6"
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
          <Link href={routes.public.partner}>
            <ChefHat aria-hidden="true" className="size-4" />
            <span>Apply as a Home Chef</span>
          </Link>
        </Button>
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
