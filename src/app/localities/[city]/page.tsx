// src/app/localities/[city]/page.tsx
// Cookie-free ISR city-level SEO hub connecting /kitchens breadcrumbs to neighbourhood & tiffin hubs.
import { ChevronRight, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge, Button, EmptyState } from "@/components/ui";
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import { formatInrFromPaise } from "@/lib/utils/money";
import {
  getCityHubStaticParams,
  loadCityHubData,
} from "@/server/domains/kitchens/seo-hubs.service";

import type { Metadata } from "next";

export const revalidate = 300;

interface CityHubPageProps {
  params: Promise<{ city: string }>;
}

/** Pre-renders active database city hubs when env vars are available at build time. */
export async function generateStaticParams(): Promise<{ readonly city: string }[]> {
  return [...(await getCityHubStaticParams())];
}

/** Generates canonical city SEO metadata, enforcing `noindex` when zero live kitchens exist. */
export async function generateMetadata({ params }: CityHubPageProps): Promise<Metadata> {
  const { city } = await params;
  const data = await loadCityHubData(city);
  if (!data) {
    return buildPageMetadata({
      title: "City not found",
      description: "The requested city is not currently active.",
      canonicalPath: routes.public.kitchens,
      noIndex: true,
    });
  }

  const priceSnippet =
    data.lowestPerMealPaise && data.lowestPerMealPaise > 0
      ? ` Daily tiffins from ${formatInrFromPaise(data.lowestPerMealPaise)}/meal.`
      : "";
  const isIndexable = data.kitchens.length >= SEO_LIMITS.minLocalityHubKitchens;

  return buildPageMetadata({
    title: `Home-Cooked Food in ${data.cityName}`,
    description: `Order fresh homemade meals from FSSAI-verified home chefs across ${data.localities.length} ${data.localities.length === 1 ? "neighbourhood" : "neighbourhoods"} in ${data.cityName} on ${brandConfig.name}.${priceSnippet}`,
    canonicalPath: routes.public.localityCity(data.citySlug),
    robotsMode: isIndexable ? "index" : "noindex-follow",
  });
}

/** Programmatic ISR city hub listing approved kitchens and neighbourhood links. */
export default async function CityHubPage({ params }: CityHubPageProps) {
  const { city } = await params;
  const data = await loadCityHubData(city);
  if (!data) notFound();

  const baseUrl = getCanonicalSiteUrl();
  const cityPath = routes.public.localityCity(data.citySlug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
    { name: data.cityName, url: `${baseUrl}${cityPath}` },
  ]);
  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: `Home Kitchens in ${data.cityName}`,
    description: `Verified home kitchens and tiffin services across ${data.cityName}.`,
    url: `${baseUrl}${cityPath}`,
    items: data.kitchens.map((k) => ({
      name: k.displayName,
      url: `${baseUrl}${routes.public.kitchen(k.slug)}`,
    })),
  });

  return (
    <MarketplaceShell
      chromeMode="editorial"
      isAuthenticated={false}
      localities={data.headerLocalities}
      initialLocationLabel={data.cityName}
      mobileHeader={{
        title: data.cityName,
        backHref: routes.public.kitchens,
        backLabel: "Back to kitchens",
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

      <div className="space-y-6 sm:space-y-8">
        <nav
          aria-label="Breadcrumb"
          className="text-text-secondary flex flex-wrap items-center gap-1 text-xs sm:text-sm"
        >
          <Link
            href={routes.public.home}
            className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Home
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
          <Link
            href={routes.public.kitchens}
            className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Kitchens
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="text-text-primary px-1 font-semibold">{data.cityName}</span>
        </nav>

        <header className="bg-surface ring-border-subtle/60 space-y-3 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 sm:p-6">
          <Badge variant="success">
            <ShieldCheck aria-hidden="true" className="mr-1 size-3.5" />
            FSSAI-Verified Home Kitchens · {data.stateName || data.cityName}
          </Badge>
          <h1 className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl">
            Home-Cooked Food in {data.cityName}
          </h1>
          <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
            Discover {data.kitchens.length} verified home{" "}
            {data.kitchens.length === 1 ? "kitchen" : "kitchens"} across {data.localities.length}{" "}
            {data.localities.length === 1 ? "neighbourhood" : "neighbourhoods"} in {data.cityName}
            {data.tiffinKitchenCount > 0 && data.lowestPerMealPaise
              ? `, including ${data.tiffinKitchenCount} daily tiffin services starting from ${formatInrFromPaise(data.lowestPerMealPaise)}/meal`
              : ""}
            .
          </p>
          <div className="pt-1">
            <Button asChild variant="outline" size="md">
              <Link href={routes.public.tiffinCity(data.citySlug)}>
                Daily Tiffins in {data.cityName}
              </Link>
            </Button>
          </div>
        </header>

        <section aria-labelledby="city-kitchens-heading" className="space-y-4">
          <h2
            id="city-kitchens-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            Verified Kitchens in {data.cityName}
          </h2>
          {data.kitchens.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.kitchens.map((kitchen, index) => (
                <KitchenCard
                  key={kitchen.id}
                  kitchen={toPublicKitchenCardData(kitchen)}
                  priority={index < 2}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<UtensilsCrossed className="size-5" />}
              title={`No home kitchens live in ${data.cityName} yet`}
              description={`New FSSAI-verified chefs in ${data.cityName} are onboarding soon. Apply to cook or browse active cities.`}
              action={
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.partner}>Partner as a Home Chef</Link>
                </Button>
              }
            />
          )}
        </section>

        <LocalitySeoLinksStrip
          localities={data.localities}
          heading={`Neighbourhoods & Daily Tiffins in ${data.cityName}`}
        />
      </div>
    </MarketplaceShell>
  );
}
