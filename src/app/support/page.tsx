// src/app/support/page.tsx
// Cookie-free ISR Help & Support Hub hydrating the authenticated dispute desk client-side when signed in.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ClientSupportDeskSlot } from "@/features/support/client-support-desk-slot";
import { SupportHubView } from "@/features/support/support-hub-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd } from "@/lib/seo/structured-data-hubs";
import { SUPPORT_FAQS } from "@/lib/seo/support-faqs";

import type { Metadata } from "next";

export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "Help & Support",
  description: `Get help with ${brandConfig.name} orders, UPI verification, tiffin skips, refunds, and home chef partner onboarding.`,
  canonicalPath: routes.public.support,
});

/** `/support` Contact, FAQ, and Authenticated Dispute Desk Hub route. */
export default async function SupportPage() {
  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Help & Support",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFaqPageJsonLd(SUPPORT_FAQS)) }}
      />
      <SupportHubView disputeDeskSlot={<ClientSupportDeskSlot />} />
    </AuthenticatedMarketplaceShell>
  );
}
