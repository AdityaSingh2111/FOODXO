// src/app/sitemap.ts
// Revalidated XML sitemap emitting marketplace hubs, locality & tiffin SEO pages, and approved kitchens.
import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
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
    { url: `${baseUrl}${routes.public.partner}`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}${routes.public.support}`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}${routes.public.terms}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.privacyPolicy}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.refundPolicy}`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}${routes.public.foodSafety}`, changeFrequency: "monthly", priority: 0.5 },
  ];

  const localityEntries: MetadataRoute.Sitemap = localities.flatMap((locality) => {
    const parsedTime = Date.parse(locality.updatedAt);
    const lastModified = Number.isNaN(parsedTime) ? undefined : new Date(parsedTime);
    const citySlug = slugifyCity(locality.city);
    return [
      {
        url: `${baseUrl}${routes.public.locality(citySlug, locality.slug)}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "daily" as const,
        priority: 0.85,
      },
      {
        url: `${baseUrl}${routes.public.tiffinLocality(locality.slug)}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: "daily" as const,
        priority: 0.85,
      },
    ];
  });

  const kitchenEntries: MetadataRoute.Sitemap = kitchens.map((kitchen) => {
    const parsedTime = Date.parse(kitchen.updatedAt);
    return {
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
      ...(Number.isNaN(parsedTime) ? {} : { lastModified: new Date(parsedTime) }),
      changeFrequency: "hourly",
      priority: 0.8,
    };
  });

  return [...staticEntries, ...localityEntries, ...kitchenEntries];
}
