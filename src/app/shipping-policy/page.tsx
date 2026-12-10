// src/app/shipping-policy/page.tsx
// Cookie-free ISR Delivery & Shipping Policy page rendered inside MarketplaceShell.
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ShippingPolicyView } from "@/features/policies/shipping-policy-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Delivery & Shipping Policy",
  description: `Hyperlocal delivery windows, Breakfast, Lunch, and Dinner IST cut-offs, rider wait rules, and packaging standards on ${brandConfig.name}.`,
  canonicalPath: routes.public.shippingPolicy,
});

/** Public `/shipping-policy` governance policy page. */
export default async function ShippingPolicyPage() {
  const baseUrl = getCanonicalSiteUrl();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Delivery Policy", url: `${baseUrl}${routes.public.shippingPolicy}` },
  ]);

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Delivery Policy",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <ShippingPolicyView />
    </AuthenticatedMarketplaceShell>
  );
}
