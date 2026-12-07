// src/app/privacy-policy/page.tsx
// Public SSR Privacy Policy page rendered inside MarketplaceShell.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { PrivacyPolicyView } from "@/features/policies/privacy-policy-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Privacy Policy",
  description: `How ${brandConfig.name} collects, uses, and safeguards account details, delivery addresses, location preferences, and manual UPI references.`,
  canonicalPath: routes.public.privacyPolicy,
});

/** Public `/privacy-policy` governance policy page. */
export default async function PrivacyPolicyPage() {
  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Privacy Policy",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <PrivacyPolicyView />
    </AuthenticatedMarketplaceShell>
  );
}
