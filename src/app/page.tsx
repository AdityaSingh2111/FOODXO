// src/app/page.tsx
// Public marketplace landing page discovering active localities and approved neighbourhood home kitchens.
import { MapPin, UtensilsCrossed } from "lucide-react";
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
import { appConfig } from "@/config/app";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: appConfig.name,
  description: appConfig.tagline,
  canonicalPath: routes.public.home,
});

async function loadLandingDiscoveryData() {
  try {
    const [localities, kitchens] = await Promise.all([
      listActiveLocalities(),
      listPublicKitchens(),
    ]);
    return { localities, kitchens };
  } catch {
    return { localities: [], kitchens: [] };
  }
}

/**
 * Public discovery entry displaying active localities and featured approved home kitchens.
 */
export default async function HomePage() {
  const { localities, kitchens } = await loadLandingDiscoveryData();
  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));
  const featuredKitchens = kitchens.slice(0, 6);

  return (
    <AuthenticatedMarketplaceShell>
      <section className="border-border-subtle bg-surface rounded-[var(--card-radius)] border p-6 sm:p-8">
        <div className="max-w-2xl space-y-4">
          <Badge variant="accent">Fresh daily batches</Badge>
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-4xl">
            {appConfig.tagline}
          </h1>
          <p className="text-text-secondary text-sm leading-relaxed sm:text-base">
            Pre-order small-batch home-cooked meals before kitchen cut-off windows close. Every
            kitchen operates in an active neighbourhood locality with transparent pricing.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={routes.public.kitchens}>Browse kitchens</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={routes.customer.orders}>Track my orders</Link>
            </Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="localities-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="localities-heading" className="font-display text-text-primary text-xl font-bold">
            Active service localities
          </h2>
        </div>

        {localities.length === 0 ? (
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="Service localities are launching soon"
            description="No active delivery neighbourhoods have been published yet. Check back once an area goes live."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {localities.map((locality) => (
              <Card key={locality.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{locality.name}</CardTitle>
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
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="featured-kitchens-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="featured-kitchens-heading"
            className="font-display text-text-primary text-xl font-bold"
          >
            Neighbourhood home kitchens
          </h2>
          {kitchens.length > 0 ? (
            <Button asChild variant="ghost" size="md">
              <Link href={routes.public.kitchens}>View all kitchens</Link>
            </Button>
          ) : null}
        </div>

        {featuredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="No approved kitchens published yet"
            description="Verified home chefs in active localities will appear here once approved and accepting orders."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredKitchens.map((kitchen) => (
              <KitchenCard
                key={kitchen.id}
                kitchen={{
                  id: kitchen.id,
                  slug: kitchen.slug,
                  displayName: kitchen.display_name,
                  description: kitchen.description,
                  isAcceptingOrders: kitchen.is_accepting_orders,
                  fssaiNumber: kitchen.fssai_number,
                  localityName: localityById.get(kitchen.locality_id),
                }}
              />
            ))}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
