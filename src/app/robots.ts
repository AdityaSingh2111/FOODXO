// src/app/robots.ts
// Generates /robots.txt allowing public discovery while keeping linked noindex routes crawlable
// so search engines read their noindex directives cleanly, and blocking internal/private paths.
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
          "/api/",
          routes.admin.dashboard,
          routes.chef.dashboard,
          routes.customer.checkout,
          routes.customer.wallet,
          routes.customer.addresses,
          routes.customer.settings,
          routes.customer.notifications,
          routes.public.partnerApply,
          routes.public.offline,
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
