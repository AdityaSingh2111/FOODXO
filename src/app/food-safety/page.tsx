// src/app/food-safety/page.tsx
// Public SSR Food Safety & FSSAI Standards page rendered inside MarketplaceShell.
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { FoodSafetyView } from "@/features/policies/food-safety-view";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const revalidate = 86400;

export const metadata: Metadata = buildPageMetadata({
  title: "Food Safety & FSSAI Standards",
  description: `Mandatory 14-digit FSSAI onboarding checks, Pure Veg kitchen isolation, tamper-evident packaging, and fresh batch cooking standards on ${brandConfig.name}.`,
  canonicalPath: routes.public.foodSafety,
});

/** Public `/food-safety` governance policy page. */
export default async function FoodSafetyPage() {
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
      <FoodSafetyView />
    </AuthenticatedMarketplaceShell>
  );
}
