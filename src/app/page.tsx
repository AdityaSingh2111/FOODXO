// src/app/page.tsx
// Public marketplace landing page wired to brandConfig, live localities, and verified kitchens.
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
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { LandingHero } from "@/features/discovery/landing-hero";
import { LandingHowItWorks } from "@/features/discovery/landing-how-it-works";
import { LandingTrustStrip } from "@/features/discovery/landing-trust-strip";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicKitchenNextSlots } from "@/server/domains/catalog/catalog.service";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";

import type { PublicKitchenNextSlot } from "@/server/domains/catalog/catalog.service";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: brandConfig.name,
  description: brandConfig.description,
  canonicalPath: routes.public.home,
});

async function loadLandingDiscoveryData(): Promise<{
  localities: Awaited<ReturnType<typeof listActiveLocalities>>;
  kitchens: Awaited<ReturnType<typeof listPublicKitchens>>;
  nextSlots: Record<string, PublicKitchenNextSlot>;
}> {
  try {
    const [localities, kitchens] = await Promise.all([
      listActiveLocalities(),
      listPublicKitchens(),
    ]);
    const nextSlots = await listPublicKitchenNextSlots(kitchens.map((k) => k.id)).catch(
      (): Record<string, PublicKitchenNextSlot> => ({})
    );
    return { localities, kitchens, nextSlots };
  } catch {
    return { localities: [], kitchens: [], nextSlots: {} };
  }
}

/**
 * Public discovery entry showcasing editorial hero, trust strip, workflow, localities, and kitchens.
 */
export default async function HomePage() {
  const { localities, kitchens, nextSlots } = await loadLandingDiscoveryData();
  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));
  const kitchenCountByLocality = new Map<string, number>();
  for (const kitchen of kitchens) {
    kitchenCountByLocality.set(
      kitchen.locality_id,
      (kitchenCountByLocality.get(kitchen.locality_id) ?? 0) + 1
    );
  }
  const featuredKitchens = kitchens.slice(0, 6);

  return (
    <AuthenticatedMarketplaceShell>
      <LandingHero
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeKitchenCount={kitchens.length}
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
            Featured kitchens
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
            title="No kitchens live yet"
            description="Verified home chefs in your area will appear here shortly."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredKitchens.map((kitchen) => {
              const nextSlot = nextSlots[kitchen.id];
              return (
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
                    nextSlotLabel: nextSlot?.mealSlot ?? null,
                    nextCutoffAt: nextSlot?.orderCutoffAt ?? null,
                  }}
                />
              );
            })}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
