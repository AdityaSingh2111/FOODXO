// src/app/sitemap.ts
// Revalidated XML sitemap emitting marketplace hubs, locality & tiffin SEO pages, and approved kitchens.
import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
import { SEO_LIMITS } from "@/lib/seo/seo.config";
import { getCachedSitemapEntries } from "@/server/cache/catalog-cache";

import type { MetadataRoute } from "next";

export const revalidate = 300;

/**
 * Generates `/sitemap.xml` via cookie-free tagged `unstable_cache`, gracefully falling back
 * to core static discovery routes when DB credentials are absent during offline build.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getCanonicalSiteUrl();
  let kitchens: readonly { readonly slug: string; readonly updatedAt: string }[] = [];
  let localities: readonly {
    readonly slug: string;
    readonly city: string;
    readonly updatedAt: string;
    readonly kitchenCount?: number;
    readonly tiffinKitchenCount?: number;
  }[] = [];
  try {
    const entries = await getCachedSitemapEntries();
    kitchens = entries.kitchens;
    localities = entries.localities;
  } catch {
    kitchens = [];
    localities = [];
  }

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}${routes.public.home}`, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}${routes.public.kitchens}`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}${routes.public.tiffins}`, changeFrequency: "daily", priority: 0.85 },
    ...(localities.length >= 1
      ? [
          {
            url: `${baseUrl}${routes.public.localities}`,
            changeFrequency: "daily" as const,
            priority: 0.75,
          },
        ]
      : []),
    { url: `${baseUrl}${routes.public.about}`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}${routes.public.contact}`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}${routes.public.partner}`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}${routes.public.support}`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}${routes.public.terms}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.privacyPolicy}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.refundPolicy}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.shippingPolicy}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.foodSafety}`, changeFrequency: "monthly", priority: 0.5 },
  ];

  const cityAggregates = new Map<
    string,
    { hasKitchens: boolean; hasTiffins: boolean; lastModified?: Date }
  >();

  const localityEntries: MetadataRoute.Sitemap = localities.flatMap((locality) => {
    const parsedTime = Date.parse(locality.updatedAt);
    const lastModified = Number.isNaN(parsedTime) ? undefined : new Date(parsedTime);
    const citySlug = slugifyCity(locality.city);
    const hasKitchens =
      typeof locality.kitchenCount === "number"
        ? locality.kitchenCount >= SEO_LIMITS.minLocalityHubKitchens
        : true;
    const hasTiffins =
      typeof locality.tiffinKitchenCount === "number"
        ? locality.tiffinKitchenCount >= SEO_LIMITS.minTiffinHubKitchens
        : true;

    const existingCity = cityAggregates.get(citySlug) ?? {
      hasKitchens: false,
      hasTiffins: false,
    };
    const nextLastModified =
      lastModified &&
      (!existingCity.lastModified || lastModified.getTime() > existingCity.lastModified.getTime())
        ? lastModified
        : existingCity.lastModified;

    cityAggregates.set(citySlug, {
      hasKitchens: existingCity.hasKitchens || hasKitchens,
      hasTiffins: existingCity.hasTiffins || hasTiffins,
      ...(nextLastModified ? { lastModified: nextLastModified } : {}),
    });

    const entriesForLocality: MetadataRoute.Sitemap = [];
    if (hasKitchens) {
      entriesForLocality.push({
        url: `${baseUrl}${routes.public.locality(citySlug, locality.slug)}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "daily" as const,
        priority: 0.85,
      });
    }
    if (hasTiffins) {
      entriesForLocality.push({
        url: `${baseUrl}${routes.public.tiffinLocality(citySlug, locality.slug)}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "daily" as const,
        priority: 0.85,
      });
    }
    return entriesForLocality;
  });

  const cityEntries: MetadataRoute.Sitemap = [...cityAggregates.entries()].flatMap(
    ([citySlug, agg]) => {
      const result: MetadataRoute.Sitemap = [];
      if (agg.hasKitchens) {
        result.push({
          url: `${baseUrl}${routes.public.localityCity(citySlug)}`,
          ...(agg.lastModified ? { lastModified: agg.lastModified } : {}),
          changeFrequency: "daily" as const,
          priority: 0.85,
        });
      }
      if (agg.hasTiffins) {
        result.push({
          url: `${baseUrl}${routes.public.tiffinCity(citySlug)}`,
          ...(agg.lastModified ? { lastModified: agg.lastModified } : {}),
          changeFrequency: "daily" as const,
          priority: 0.85,
        });
      }
      return result;
    }
  );

  const kitchenEntries: MetadataRoute.Sitemap = kitchens.map((kitchen) => {
    const parsedTime = Date.parse(kitchen.updatedAt);
    return {
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
      ...(Number.isNaN(parsedTime) ? {} : { lastModified: new Date(parsedTime) }),
      changeFrequency: "hourly",
      priority: 0.8,
    };
  });

  return [...staticEntries, ...cityEntries, ...localityEntries, ...kitchenEntries];
}
