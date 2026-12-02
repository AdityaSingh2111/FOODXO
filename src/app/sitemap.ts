// src/app/sitemap.ts
// Dynamic XML sitemap emitting public marketplace hubs and active approved kitchen URLs.
import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { listPublicSitemapKitchenSlugs } from "@/server/domains/kitchens/kitchens.service";

import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

/**
 * Generates `/sitemap.xml` dynamically using public approved kitchens while gracefully
 * falling back to core discovery routes when DB credentials are absent during build.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getCanonicalSiteUrl();
  let kitchens: readonly { readonly slug: string; readonly updatedAt: string }[] = [];
  try {
    kitchens = await listPublicSitemapKitchenSlugs();
  } catch {
    kitchens = [];
  }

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
      url: `${baseUrl}${routes.public.support}`,
      changeFrequency: "weekly",
      priority: 0.6,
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
  ];

  const kitchenEntries: MetadataRoute.Sitemap = kitchens.map((kitchen) => {
    const parsedTime = Date.parse(kitchen.updatedAt);
    return {
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
      ...(Number.isNaN(parsedTime) ? {} : { lastModified: new Date(parsedTime) }),
      changeFrequency: "hourly",
      priority: 0.8,
    };
  });

  return [...staticEntries, ...kitchenEntries];
}
