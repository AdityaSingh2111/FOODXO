// src/app/terms/page.tsx
// Public SSR Terms of Service page rendered inside MarketplaceShell.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { TermsPolicyView } from "@/features/policies/terms-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Terms of Service",
  description: `${brandConfig.name} tiffin service cadences, IST slot cut-offs, rollover windows, Pure Veg guarantees, and partner kitchen terms.`,
  canonicalPath: routes.public.terms,
});

/** Public `/terms` governance policy page. */
export default async function TermsPage() {
  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Terms of Service",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <TermsPolicyView />
    </AuthenticatedMarketplaceShell>
  );
}
