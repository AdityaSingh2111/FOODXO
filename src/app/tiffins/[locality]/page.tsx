// src/app/tiffins/[locality]/page.tsx
// Cookie-free ISR SEO hub page for recurring daily homemade lunch & dinner tiffin services.
import { notFound } from "next/navigation";

import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { SeoHubView } from "@/features/discovery/seo-hub-view";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { buildTiffinHubCopy } from "@/lib/seo/locality-seo-copy";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd, buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import {
  getTiffinHubStaticParams,
  loadTiffinLocalityHubData,
} from "@/server/domains/kitchens/seo-hubs.service";

import type { Metadata } from "next";

export const revalidate = 300;

interface TiffinLocalityPageProps {
  params: Promise<{ locality: string }>;
}

/** Pre-renders active database tiffin hubs when env vars are available at build time. */
export async function generateStaticParams(): Promise<{ readonly locality: string }[]> {
  return [...(await getTiffinHubStaticParams())];
}

/** Generates canonical daily-tiffin neighbourhood SEO metadata or `noindex` 404 metadata. */
export async function generateMetadata({ params }: TiffinLocalityPageProps): Promise<Metadata> {
  const { locality } = await params;
  const data = await loadTiffinLocalityHubData(locality);
  if (!data) {
    return buildPageMetadata({
      title: "Tiffin locality not found",
      description: "The requested daily tiffin neighbourhood is not currently active.",
      canonicalPath: routes.public.kitchens,
      noIndex: true,
    });
  }

  const copy = buildTiffinHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    tiffinKitchenCount: data.tiffinKitchens.length,
    lowestPerMealPaise: data.lowestPerMealPaise,
  });

  return buildPageMetadata({
    title: copy.metaTitle,
    description: copy.metaDescription,
    canonicalPath: routes.public.tiffinLocality(data.locality.slug),
  });
}

/** Programmatic ISR neighbourhood hub for homemade daily tiffin subscriptions. */
export default async function TiffinLocalityHubPage({ params }: TiffinLocalityPageProps) {
  const { locality } = await params;
  const data = await loadTiffinLocalityHubData(locality);
  if (!data) notFound();

  const copy = buildTiffinHubCopy({
    localityName: data.locality.name,
    cityName: data.locality.city,
    tiffinKitchenCount: data.tiffinKitchens.length,
    lowestPerMealPaise: data.lowestPerMealPaise,
  });

  const baseUrl = getCanonicalSiteUrl();
  const hubPath = routes.public.tiffinLocality(data.locality.slug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Kitchens", url: `${baseUrl}${routes.public.kitchens}` },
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
    <MarketplaceShell
      chromeMode="editorial"
      isAuthenticated={false}
      localities={data.headerLocalities}
      activeLocalitySlug={data.locality.slug}
      initialLocationLabel={data.locality.name}
      mobileHeader={{
        title: `${data.locality.name} Tiffins`,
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
        otherLocalities={data.otherLocalities}
      />
    </MarketplaceShell>
  );
}
