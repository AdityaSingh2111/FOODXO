// src/app/robots.ts
// Generates /robots.txt allowing public discovery pages while blocking private/transactional routes.
import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";

import type { MetadataRoute } from "next";

/**
 * Next.js MetadataRoute robots configuration derived from centralised routes and canonical origin.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = getCanonicalSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: routes.public.home,
        disallow: [
          routes.admin.dashboard,
          routes.chef.dashboard,
          "/api",
          routes.customer.checkout,
          routes.customer.orders,
          routes.customer.subscriptions,
          routes.customer.addresses,
          routes.customer.wallet,
          routes.customer.settings,
          routes.customer.notifications,
          "/auth",
          routes.public.partnerApply,
          routes.public.offline,
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
