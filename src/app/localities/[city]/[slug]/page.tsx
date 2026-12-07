// src/app/localities/[city]/[slug]/page.tsx
// Cookie-free ISR local SEO hub page showcasing verified home kitchens in an active city & neighbourhood.
import { notFound } from "next/navigation";

import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { SeoHubView } from "@/features/discovery/seo-hub-view";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { buildLocalityHubCopy } from "@/lib/seo/locality-seo-copy";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd, buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import {
  getLocalityHubStaticParams,
  loadLocalityHubData,
} from "@/server/domains/kitchens/seo-hubs.service";

import type { Metadata } from "next";

export const revalidate = 300;

interface LocalityHubPageProps {
  params: Promise<{ city: string; slug: string }>;
}

/** Pre-renders active database city/locality hubs when env vars are available at build time. */
export async function generateStaticParams(): Promise<
  { readonly city: string; readonly slug: string }[]
> {
  return [...(await getLocalityHubStaticParams())];
}

/** Generates canonical locality SEO metadata, enforcing `noindex` when zero live kitchens exist. */
export async function generateMetadata({ params }: LocalityHubPageProps): Promise<Metadata> {
  const { city, slug } = await params;
  const data = await loadLocalityHubData(city, slug);
  if (!data) {
    return buildPageMetadata({
      title: "Locality not found",
      description: "The requested neighbourhood is not currently active.",
      canonicalPath: routes.public.kitchens,
      noIndex: true,
    });
  }

  const copy = buildLocalityHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    kitchenCount: data.kitchens.length,
    pureVegCount: data.pureVegCount,
    tiffinKitchenCount: data.tiffinKitchenCount,
    enrichment: data.enrichment,
  });
  const isIndexable = data.kitchens.length >= SEO_LIMITS.minLocalityHubKitchens;

  return buildPageMetadata({
    title: copy.metaTitle,
    description: copy.metaDescription,
    canonicalPath: routes.public.locality(data.locality.citySlug, data.locality.slug),
    robotsMode: isIndexable ? "index" : "noindex-follow",
  });
}

/** Programmatic ISR neighbourhood hub for verified homemade food delivery. */
export default async function LocalityHubPage({ params }: LocalityHubPageProps) {
  const { city, slug } = await params;
  const data = await loadLocalityHubData(city, slug);
  if (!data) notFound();

  const copy = buildLocalityHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    kitchenCount: data.kitchens.length,
    pureVegCount: data.pureVegCount,
    tiffinKitchenCount: data.tiffinKitchenCount,
    enrichment: data.enrichment,
  });

  const baseUrl = getCanonicalSiteUrl();
  const hubPath = routes.public.locality(data.locality.citySlug, data.locality.slug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
    {
      name: data.locality.city,
      url: `${baseUrl}${routes.public.localityCity(data.locality.citySlug)}`,
    },
    { name: data.locality.name, url: `${baseUrl}${hubPath}` },
  ]);
  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: copy.h1,
    description: copy.metaDescription,
    url: `${baseUrl}${hubPath}`,
    items: data.kitchens.map((k) => ({
      name: k.displayName,
      url: `${baseUrl}${routes.public.kitchen(k.slug)}`,
    })),
  });
  const faqJsonLd = buildFaqPageJsonLd(copy.faqs);

  return (
    <MarketplaceShell
      chromeMode="editorial"
      isAuthenticated={false}
      localities={data.headerLocalities}
      activeLocalitySlug={data.locality.slug}
      initialLocationLabel={data.locality.name}
      mobileHeader={{
        title: data.locality.name,
        backHref: routes.public.localityCity(data.locality.citySlug),
        backLabel: `Back to ${data.locality.city}`,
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
        mode="locality"
        locality={data.locality}
        h1={copy.h1}
        heroLead={copy.heroLead}
        highlights={copy.highlights}
        faqs={copy.faqs}
        kitchens={data.kitchens}
        enrichment={data.enrichment}
        otherLocalities={data.otherLocalities}
      />
    </MarketplaceShell>
  );
}
