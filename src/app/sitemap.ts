// src/app/sitemap.ts
// Dynamic XML sitemap emitting public marketplace hubs and active approved kitchen URLs.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { listPublicSitemapKitchenSlugs } from "@/server/domains/kitchens/kitchens.service";

import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

/**
 * Generates `/sitemap.xml` dynamically using public approved kitchens while gracefully
 * falling back to core discovery routes when DB credentials are absent during build.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = brandConfig.urls.siteUrl;
  const kitchens = await listPublicSitemapKitchenSlugs();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}${routes.public.home}`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}${routes.public.kitchens}`,
      changeFrequency: "hourly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}${routes.public.partner}`,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}${routes.public.terms}`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}${routes.public.privacyPolicy}`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}${routes.public.refundPolicy}`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}${routes.public.foodSafety}`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}${routes.public.support}`,
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  const kitchenEntries: MetadataRoute.Sitemap = kitchens.map((kitchen) => ({
    url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    lastModified: new Date(kitchen.updatedAt),
    changeFrequency: "hourly",
    priority: 0.8,
  }));

  return [...staticEntries, ...kitchenEntries];
}
