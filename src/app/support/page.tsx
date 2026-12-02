// src/app/support/page.tsx
// Public SSR Help & Support Hub route wrapped inside AuthenticatedMarketplaceShell.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { SupportHubView } from "@/features/support/support-hub-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Help & Support",
  description: `Get help with ${brandConfig.name} orders, UPI verification, tiffin skips, refunds, and home chef partner onboarding.`,
  canonicalPath: routes.public.support,
});

/** Public `/support` Contact & FAQ Hub route. */
export default async function SupportPage() {
  return (
    <AuthenticatedMarketplaceShell
      chromeMode="editorial"
      mobileHeader={{
        title: "Help & Support",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <SupportHubView />
    </AuthenticatedMarketplaceShell>
  );
}
