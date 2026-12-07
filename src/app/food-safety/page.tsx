// src/app/food-safety/page.tsx
// Public SSR Food Safety & FSSAI Standards page rendered inside MarketplaceShell with 1:1 JSON-LD schema.
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { FoodSafetyView } from "@/features/policies/food-safety-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd } from "@/lib/seo/structured-data-hubs";
import { FOOD_SAFETY_FAQS } from "@/lib/seo/trust-faqs";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Food Safety & FSSAI Standards",
  description: `Mandatory 14-digit FSSAI onboarding checks, Pure Veg kitchen isolation, tamper-evident packaging, and fresh batch cooking standards on ${brandConfig.name}.`,
  canonicalPath: routes.public.foodSafety,
});

/** Public `/food-safety` governance policy page. */
export default async function FoodSafetyPage() {
  const baseUrl = getCanonicalSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Food Safety", url: `${baseUrl}${routes.public.foodSafety}` },
  ]);
  const faqJsonLd = buildFaqPageJsonLd(FOOD_SAFETY_FAQS);

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Food Safety",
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
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <FoodSafetyView />
    </AuthenticatedMarketplaceShell>
  );
}
