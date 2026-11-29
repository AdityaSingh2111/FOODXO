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
    name: brandConfig.pwa.name,
    short_name: brandConfig.pwa.shortName,
    description: brandConfig.pwa.description,
    start_url: routes.public.home,
    scope: routes.public.home,
    display: "standalone",
    orientation: "portrait",
    theme_color: brandConfig.theme.themeColor,
    background_color: brandConfig.theme.backgroundColor,
    icons: [
      {
        src: brandConfig.identity.icons.pwa192,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: brandConfig.identity.icons.pwa512,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: brandConfig.identity.icons.pwaMaskable512,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
