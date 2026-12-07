// src/app/refund-policy/page.tsx
// Public SSR Refund & Cancellation Policy page rendered inside MarketplaceShell.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { RefundPolicyView } from "@/features/policies/refund-policy-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Refund & Cancellation Policy",
  description: `How ${brandConfig.name} calculates pre-start deductions, mid-plan pro-rata subscription refunds, kitchen-failure protections, and UPI refund timelines.`,
  canonicalPath: routes.public.refundPolicy,
});

/** Public `/refund-policy` governance policy page. */
export default async function RefundPolicyPage() {
  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      mobileHeader={{
        title: "Refund Policy",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <RefundPolicyView />
    </AuthenticatedMarketplaceShell>
  );
}
