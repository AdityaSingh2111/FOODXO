// src/app/localities/page.tsx
// Cookie-free ISR Service Areas Directory listing active cities, localities, kitchen counts, and tiffin hubs.
import { ChevronRight, MapPin, ShieldCheck, UtensilsCrossed } from "lucide-react";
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
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";

import type { Metadata } from "next";

export const revalidate = 300;

interface CityLocalityGroup {
  readonly cityName: string;
  readonly citySlug: string;
  readonly stateName: string;
  readonly localities: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly pincodes: readonly string[];
    readonly kitchenCount: number;
    readonly tiffinCount: number;
  }[];
}

/** Builds metadata for `/localities`, gating indexation with `noindex-follow` when unseeded. */
export async function generateMetadata(): Promise<Metadata> {
  const localities = await getCachedActiveLocalities().catch(() => []);
  const hasLocalities = localities.length >= 1;

  return buildPageMetadata({
    title: "Service Areas & Active Localities",
    description: hasLocalities
      ? `Explore ${localities.length} active neighbourhoods where ${brandConfig.name} home chefs deliver fresh meals and daily tiffins.`
      : `Browse active neighbourhoods and service areas where ${brandConfig.name} home chefs deliver homemade food.`,
    canonicalPath: routes.public.localities,
    robotsMode: hasLocalities ? "index" : "noindex-follow",
  });
}

/** Public `/localities` Service Areas Directory served via cookie-free ISR. */
export default async function LocalitiesDirectoryPage() {
  const [localities, kitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const countsByLocality = new Map<string, { total: number; tiffin: number }>();
  for (const kitchen of kitchens) {
    const existing = countsByLocality.get(kitchen.localityId) ?? { total: 0, tiffin: 0 };
    countsByLocality.set(kitchen.localityId, {
      total: existing.total + 1,
      tiffin: existing.tiffin + (kitchen.hasTiffinPlans ? 1 : 0),
    });
  }

  const cityGroupsMap = new Map<string, CityLocalityGroup>();
  for (const loc of localities) {
    const citySlug = slugifyCity(loc.city);
    const counts = countsByLocality.get(loc.id) ?? { total: 0, tiffin: 0 };
    const existingGroup = cityGroupsMap.get(citySlug) ?? {
      cityName: loc.city,
      citySlug,
      stateName: loc.state_name,
      localities: [],
    };
    existingGroup.localities.push({
      id: loc.id,
      name: loc.name,
      slug: loc.slug,
      pincodes: loc.pincodes,
      kitchenCount: counts.total,
      tiffinCount: counts.tiffin,
    });
    cityGroupsMap.set(citySlug, existingGroup);
  }

  const cityGroups = [...cityGroupsMap.values()];
  const baseUrl = getCanonicalSiteUrl();
  const directoryUrl = `${baseUrl}${routes.public.localities}`;

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Service Areas", url: directoryUrl },
  ]);

  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: `${brandConfig.name} Service Areas`,
    description: `Active neighbourhoods served by verified home kitchens on ${brandConfig.name}.`,
    url: directoryUrl,
    items: localities.map((loc) => ({
      name: `${loc.name}, ${loc.city}`,
      url: `${baseUrl}${routes.public.locality(slugifyCity(loc.city), loc.slug)}`,
    })),
  });

  const headerLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      localities={headerLocalities}
      mobileHeader={{
        title: "Service Areas",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {itemListJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
        />
      ) : null}

      <div className="mx-auto w-full max-w-5xl space-y-5 sm:space-y-8">
        <nav
          aria-label="Breadcrumb"
          className="text-text-secondary flex flex-wrap items-center gap-1 text-sm"
        >
          <Link
            href={routes.public.home}
            className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Home
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="text-text-primary px-1 font-semibold">Service Areas</span>
        </nav>

        <header className="border-border-subtle from-primary-subtle via-surface to-bg space-y-3 rounded-[var(--card-radius)] border bg-gradient-to-br p-5 sm:space-y-4 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" className="gap-1.5">
              <MapPin aria-hidden="true" className="size-3.5" />
              <span>Hyperlocal Delivery Network</span>
            </Badge>
            <Badge variant="neutral" className="gap-1.5">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              <span>FSSAI-Verified Home Kitchens</span>
            </Badge>
          </div>

          <h1 className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl">
            Active Service Areas &amp; Neighbourhoods
          </h1>
          <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
            Explore cities and neighbourhoods served by {brandConfig.name}&apos;s home kitchens and
            daily tiffin subscriptions.
          </p>
        </header>

        {cityGroups.length > 0 ? (
          <div className="space-y-6">
            {cityGroups.map((group) => (
              <section
                key={group.citySlug}
                aria-labelledby={`city-heading-${group.citySlug}`}
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id={`city-heading-${group.citySlug}`}
                    className="font-display text-text-primary text-lg font-bold tracking-tight sm:text-xl"
                  >
                    {group.cityName}, {group.stateName}
                  </h2>
                  <Link
                    href={routes.public.localityCity(group.citySlug)}
                    className="text-text-link hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    All {group.cityName} kitchens →
                  </Link>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.localities.map((loc) => (
                    <Card key={loc.id} className="bg-surface flex flex-col justify-between">
                      <CardHeader className="space-y-1.5 p-5 pb-3">
                        <CardTitle className="text-base">{loc.name}</CardTitle>
                        <p className="text-text-secondary text-sm">
                          {loc.kitchenCount} {loc.kitchenCount === 1 ? "kitchen" : "kitchens"} ·{" "}
                          {loc.tiffinCount} {loc.tiffinCount === 1 ? "tiffin hub" : "tiffin hubs"}
                        </p>
                      </CardHeader>
                      <CardContent className="space-y-3 p-5 pt-0">
                        {loc.pincodes.length > 0 ? (
                          <p className="text-text-tertiary text-xs leading-relaxed">
                            PIN codes: {loc.pincodes.slice(0, 4).join(", ")}
                            {loc.pincodes.length > 4 ? ` +${loc.pincodes.length - 4} more` : ""}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap gap-2">
                          <Button asChild variant="primary" size="md">
                            <Link href={routes.public.locality(group.citySlug, loc.slug)}>
                              View Kitchens
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="md">
                            <Link href={routes.public.tiffinLocality(group.citySlug, loc.slug)}>
                              Daily Tiffins
                            </Link>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="New neighbourhoods launching soon"
            description={`${brandConfig.name} is onboarding verified home kitchens across initial pilot localities. Browse all available kitchens or apply as a home chef.`}
            action={
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button asChild variant="primary" size="md">
                  <Link href={routes.public.kitchens}>Browse Kitchens</Link>
                </Button>
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.partner}>Cook with {brandConfig.name}</Link>
                </Button>
              </div>
            }
          />
        )}
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
