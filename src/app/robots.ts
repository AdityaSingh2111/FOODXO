// src/app/robots.ts
// Generates /robots.txt allowing public catalog/kitchen pages while blocking private/transactional routes.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

import type { MetadataRoute } from "next";

/**
 * Next.js MetadataRoute robots configuration derived from centralised routes and `brandConfig.urls.siteUrl`.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = brandConfig.urls.siteUrl;

  return {
    rules: [
      {
        userAgent: "*",
        allow: [routes.public.home, routes.public.kitchens, "/meals"],
        disallow: [
          routes.customer.checkout,
          routes.customer.orders,
          "/addresses",
          "/profile",
          routes.chef.dashboard,
          routes.admin.dashboard,
          "/auth",
          "/api",
          routes.public.offline,
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
