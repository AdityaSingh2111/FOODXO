// src/app/about/page.tsx
// Cookie-free ISR About Us page presenting brand mission, vision, standards, and structured data.
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AboutView } from "@/features/info/about-view";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildAboutPageJsonLd,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from "@/lib/seo/structured-data";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "About Us",
  description: `Learn about ${brandConfig.name}'s mission, FSSAI-verified home chef network, Pure Veg standards, and fresh daily tiffin model.`,
  canonicalPath: routes.public.about,
});

/** Public `/about` editorial page served via cookie-free ISR. */
export default async function AboutPage() {
  const baseUrl = getCanonicalSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "About Us", url: `${baseUrl}${routes.public.about}` },
  ]);
  const aboutJsonLd = buildAboutPageJsonLd({
    siteUrl: baseUrl,
    path: routes.public.about,
  });

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "About Us",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(aboutJsonLd) }}
      />
      <AboutView />
    </AuthenticatedMarketplaceShell>
  );
}
