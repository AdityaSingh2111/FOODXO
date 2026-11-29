// src/app/robots.ts
// Generates /robots.txt allowing public catalog/kitchen pages while blocking private/transactional routes.
import { getClientEnv } from "@/config/env.client";
import { routes } from "@/config/routes";

import type { MetadataRoute } from "next";

/**
 * Next.js MetadataRoute robots configuration derived from centralised routes and `NEXT_PUBLIC_APP_URL`.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = getClientEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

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
