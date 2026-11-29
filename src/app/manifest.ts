// src/app/manifest.ts
// Centralized Next.js App Router Web App Manifest powered by brandConfig and typed routes.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

import type { MetadataRoute } from "next";

/**
 * Generates `/manifest.webmanifest` dynamically from `src/config/brand.ts` and semantic colours.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brandConfig.name,
    short_name: brandConfig.shortName,
    description: brandConfig.description,
    start_url: routes.public.home,
    scope: routes.public.home,
    display: "standalone",
    orientation: "portrait",
    theme_color: brandConfig.themeColor,
    background_color: brandConfig.backgroundColor,
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
