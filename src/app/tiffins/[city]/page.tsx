// src/app/tiffins/[city]/page.tsx
// Cookie-free ISR city-level Daily Tiffins hub with permanent redirect support for legacy /tiffins/[locality] URLs.
import { CalendarClock, ChevronRight, MapPin, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";

import { Badge, Button, EmptyState } from "@/components/ui";
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { TiffinHubCadencePanel } from "@/features/discovery/tiffin-hub-cadence-panel";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildCityTiffinHubCopy } from "@/lib/seo/locality-seo-copy";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd, buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import {
  getCityTiffinsStaticParams,
  loadCityTiffinsHubData,
  loadLegacyTiffinRedirectTarget,
} from "@/server/domains/kitchens/seo-hubs.service";

import type { Metadata } from "next";

export const revalidate = 300;

interface CityTiffinsPageProps {
  params: Promise<{ city: string }>;
}

/** Pre-renders active database city tiffin hubs when env vars are available at build time. */
export async function generateStaticParams(): Promise<{ readonly city: string }[]> {
  return [...(await getCityTiffinsStaticParams())];
}

/** Generates canonical city tiffin SEO metadata, legacy redirect canonical metadata, or `noindex` 404 metadata. */
export async function generateMetadata({ params }: CityTiffinsPageProps): Promise<Metadata> {
  const { city } = await params;
  const data = await loadCityTiffinsHubData(city);
  if (data) {
    const copy = buildCityTiffinHubCopy({
      cityName: data.cityName,
      tiffinKitchenCount: data.tiffinKitchens.length,
      localityCount: data.localities.length,
      lowestPerMealPaise: data.lowestPerMealPaise,
      enrichment: data.enrichment,
    });
    const isIndexable = data.tiffinKitchens.length >= SEO_LIMITS.minTiffinHubKitchens;
    return buildPageMetadata({
      title: copy.metaTitle,
      description: copy.metaDescription,
      canonicalPath: routes.public.tiffinCity(data.citySlug),
      robotsMode: isIndexable ? "index" : "noindex-follow",
    });
  }

  const legacyTarget = await loadLegacyTiffinRedirectTarget(city);
  if (legacyTarget) {
    return buildPageMetadata({
      title: "Daily Tiffins",
      description: `Redirecting to verified homemade tiffins on ${brandConfig.name}.`,
      canonicalPath: routes.public.tiffinLocality(legacyTarget.citySlug, legacyTarget.localitySlug),
      robotsMode: "noindex-follow",
    });
  }

  return buildPageMetadata({
    title: "City tiffins not found",
    description: "The requested daily tiffin city hub is not currently active.",
    canonicalPath: routes.public.tiffins,
    noIndex: true,
  });
}

/** Programmatic ISR city tiffin hub and permanent redirect handler for legacy `/tiffins/[locality]` links. */
export default async function CityTiffinsHubPage({ params }: CityTiffinsPageProps) {
  const { city } = await params;
  const data = await loadCityTiffinsHubData(city);

  if (!data) {
    const legacyTarget = await loadLegacyTiffinRedirectTarget(city);
    if (legacyTarget) {
      permanentRedirect(
        routes.public.tiffinLocality(legacyTarget.citySlug, legacyTarget.localitySlug)
      );
    }
    notFound();
  }

  const copy = buildCityTiffinHubCopy({
    cityName: data.cityName,
    tiffinKitchenCount: data.tiffinKitchens.length,
    localityCount: data.localities.length,
    lowestPerMealPaise: data.lowestPerMealPaise,
    enrichment: data.enrichment,
  });

  const baseUrl = getCanonicalSiteUrl();
  const hubPath = routes.public.tiffinCity(data.citySlug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Daily Tiffins", url: `${baseUrl}${routes.public.tiffins}` },
    { name: data.cityName, url: `${baseUrl}${hubPath}` },
  ]);
  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: copy.h1,
    description: copy.metaDescription,
    url: `${baseUrl}${hubPath}`,
    items: data.tiffinKitchens.map((kitchen) => ({
      name: kitchen.displayName,
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    })),
  });
  const faqJsonLd = buildFaqPageJsonLd(copy.faqs);

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      localities={data.headerLocalities}
      mobileHeader={{
        title: `${data.cityName} Tiffins`,
        backHref: routes.public.tiffins,
        backLabel: "Back to tiffins",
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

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
            href={routes.public.tiffins}
            className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Daily Tiffins
          </Link>
          <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="text-text-primary px-1 font-semibold">{data.cityName}</span>
        </nav>

        <header className="bg-surface ring-border-subtle/60 space-y-4 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <ShieldCheck aria-hidden="true" className="mr-1 size-3.5" />
              FSSAI-Verified Home Chefs
            </Badge>
            <Badge variant="neutral">
              <CalendarClock aria-hidden="true" className="mr-1 size-3.5" />
              {data.cityName}, {data.stateName}
            </Badge>
          </div>

          <h1 className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl">
            {copy.h1}
          </h1>
          <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
            {copy.heroLead}
          </p>

          <ul className="text-text-secondary grid gap-2 text-xs sm:grid-cols-3 sm:text-sm">
            {copy.highlights.map((point) => (
              <li
                key={point}
                className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border px-3 py-2"
              >
                {point}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-2 pt-1">
            {data.localities.map((loc) => (
              <Link
                key={loc.id}
                href={routes.public.tiffinLocality(data.citySlug, loc.slug)}
                className="border-primary/25 bg-primary-subtle/50 text-primary hover:bg-primary-subtle focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-1.5 rounded-[var(--badge-radius)] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm"
              >
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{loc.name} Tiffins</span>
              </Link>
            ))}
            <Button asChild variant="outline" size="md">
              <Link href={routes.public.localityCity(data.citySlug)}>
                All Kitchens in {data.cityName}
              </Link>
            </Button>
          </div>
        </header>

        <TiffinHubCadencePanel
          areaName={data.cityName}
          enrichment={data.enrichment}
          kitchens={data.tiffinKitchens}
        />

        <section aria-labelledby="city-tiffin-kitchens-heading" className="space-y-4">
          <h2
            id="city-tiffin-kitchens-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            Tiffin Subscription Kitchens in {data.cityName}
          </h2>

          {data.tiffinKitchens.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.tiffinKitchens.map((kitchen, index) => (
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
              title={`No daily tiffin plans live in ${data.cityName} yet`}
              description={`Explore verified kitchens in ${data.cityName} or partner as a neighbourhood tiffin chef.`}
              action={
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.partner}>Partner as a Home Chef</Link>
                </Button>
              }
            />
          )}
        </section>

        <section
          aria-labelledby="city-tiffin-faqs-heading"
          className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-6"
        >
          <h2
            id="city-tiffin-faqs-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            {data.cityName} Daily Tiffin FAQs
          </h2>
          <div className="divide-border-subtle divide-y">
            {copy.faqs.map((faq) => (
              <div key={faq.question} className="space-y-1 py-3 first:pt-1 last:pb-1">
                <h3 className="font-display text-text-primary text-sm font-semibold sm:text-base">
                  {faq.question}
                </h3>
                <p className="text-text-secondary text-xs leading-relaxed sm:text-sm">
                  {faq.answerText}
                </p>
              </div>
            ))}
          </div>
        </section>

        <LocalitySeoLinksStrip
          localities={data.localities}
          heading={`${data.cityName} Neighbourhood Kitchen & Tiffin Hubs`}
        />
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
