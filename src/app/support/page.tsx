// src/app/support/page.tsx
// Public SSR Help & Support Hub route surfacing authenticated dispute desk when signed in.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { SupportHubView } from "@/features/support/support-hub-view";
import { SupportTicketPanel } from "@/features/support/support-ticket-panel";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { serializeJsonLd } from "@/lib/seo/structured-data";
import { buildFaqPageJsonLd } from "@/lib/seo/structured-data-hubs";
import { SUPPORT_FAQS } from "@/lib/seo/support-faqs";
import { getOptionalSessionUser } from "@/server/auth/session";
import { getAuthorizedSupportDeskData } from "@/server/domains/operations/support.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Help & Support",
  description: `Get help with ${brandConfig.name} orders, UPI verification, tiffin skips, refunds, and home chef partner onboarding.`,
  canonicalPath: routes.public.support,
});

/** `/support` Contact, FAQ, and Authenticated Dispute Desk Hub route. */
export default async function SupportPage() {
  const sessionUser = await getOptionalSessionUser().catch(() => null);
  const supportDesk = sessionUser ? await getAuthorizedSupportDeskData().catch(() => null) : null;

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFaqPageJsonLd(SUPPORT_FAQS)) }}
      />
      <SupportHubView
        disputeDeskSlot={supportDesk ? <SupportTicketPanel initialData={supportDesk} /> : null}
      />
    </AuthenticatedMarketplaceShell>
  );
}
