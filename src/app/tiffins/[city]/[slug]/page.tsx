// src/app/tiffins/[city]/[slug]/page.tsx
// Cookie-free ISR SEO hub page for recurring daily homemade lunch & dinner tiffin services by city and locality.
import { notFound } from "next/navigation";

import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { SeoHubView } from "@/features/discovery/seo-hub-view";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildTiffinHubCopy } from "@/lib/seo/locality-seo-copy";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd, buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import {
  getTiffinHubStaticParams,
  loadTiffinLocalityHubData,
} from "@/server/domains/kitchens/seo-hubs.service";

import type { Metadata } from "next";

export const revalidate = 300;

interface TiffinCityLocalityPageProps {
  params: Promise<{ city: string; slug: string }>;
}

/** Pre-renders active database `{ city, slug }` tiffin hubs when env vars are available at build time. */
export async function generateStaticParams(): Promise<
  { readonly city: string; readonly slug: string }[]
> {
  return [...(await getTiffinHubStaticParams())];
}

/** Generates canonical daily-tiffin neighbourhood SEO metadata, enforcing `noindex` when zero live tiffins exist. */
export async function generateMetadata({ params }: TiffinCityLocalityPageProps): Promise<Metadata> {
  const { city, slug } = await params;
  const data = await loadTiffinLocalityHubData(city, slug);
  if (!data) {
    return buildPageMetadata({
      title: "Tiffin locality not found",
      description: "The requested daily tiffin neighbourhood is not currently active.",
      canonicalPath: routes.public.tiffins,
      noIndex: true,
    });
  }

  const copy = buildTiffinHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    tiffinKitchenCount: data.tiffinKitchens.length,
    lowestPerMealPaise: data.lowestPerMealPaise,
    enrichment: data.enrichment,
  });
  const isIndexable = data.tiffinKitchens.length >= SEO_LIMITS.minTiffinHubKitchens;

  return buildPageMetadata({
    title: copy.metaTitle,
    description: copy.metaDescription,
    canonicalPath: routes.public.tiffinLocality(data.locality.citySlug, data.locality.slug),
    robotsMode: isIndexable ? "index" : "noindex-follow",
  });
}

/** Programmatic ISR city+neighbourhood hub for homemade daily tiffin subscriptions. */
export default async function TiffinLocalityHubPage({ params }: TiffinCityLocalityPageProps) {
  const { city, slug } = await params;
  const data = await loadTiffinLocalityHubData(city, slug);
  if (!data) notFound();

  const copy = buildTiffinHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    tiffinKitchenCount: data.tiffinKitchens.length,
    lowestPerMealPaise: data.lowestPerMealPaise,
    enrichment: data.enrichment,
  });

  const baseUrl = getCanonicalSiteUrl();
  const hubPath = routes.public.tiffinLocality(data.locality.citySlug, data.locality.slug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Daily Tiffins", url: `${baseUrl}${routes.public.tiffins}` },
    {
      name: data.locality.city,
      url: `${baseUrl}${routes.public.tiffinCity(data.locality.citySlug)}`,
    },
    { name: `${data.locality.name} Daily Tiffins`, url: `${baseUrl}${hubPath}` },
  ]);
  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: copy.h1,
    description: copy.metaDescription,
    url: `${baseUrl}${hubPath}`,
    items: data.tiffinKitchens.map((k) => ({
      name: k.displayName,
      url: `${baseUrl}${routes.public.kitchen(k.slug)}`,
    })),
  });
  const faqJsonLd = buildFaqPageJsonLd(copy.faqs);

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      localities={data.headerLocalities}
      activeLocalitySlug={data.locality.slug}
      mobileHeader={{
        title: `${data.locality.name} Tiffins`,
        backHref: routes.public.tiffinCity(data.locality.citySlug),
        backLabel: `Back to ${data.locality.city} tiffins`,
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
      <SeoHubView
        mode="tiffin"
        locality={data.locality}
        h1={copy.h1}
        heroLead={copy.heroLead}
        highlights={copy.highlights}
        faqs={copy.faqs}
        kitchens={data.tiffinKitchens}
        secondaryKitchens={data.fallbackKitchens}
        enrichment={data.enrichment}
        otherLocalities={data.otherLocalities}
      />
    </AuthenticatedMarketplaceShell>
  );
}
