// src/app/settings/page.tsx
// Non-indexed authenticated /settings page for Push notifications, channel prefs, security, and DPDP data tools.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { FavoriteKitchensCard } from "@/features/settings/favorite-kitchens-card";
import { ReferralCard } from "@/features/settings/referral-card";
import { SettingsView } from "@/features/settings/settings-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCallerFavoriteKitchens } from "@/server/domains/engagement/favorites.service";
import { getCallerReferralSnapshot } from "@/server/domains/identity/referrals.service";
import { getSettingsSnapshot } from "@/server/domains/identity/settings.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Settings",
  description: "Manage saved kitchens, notifications, two-step verification, and privacy settings.",
  canonicalPath: routes.customer.settings,
  noIndex: true,
});

/** Authenticated `/settings` page for customers and home chefs. */
export default async function SettingsPage() {
  await requireAuthenticatedUser(routes.customer.settings);
  const [result, referralSnapshot, favoriteKitchens] = await Promise.all([
    loadProtectedSsr(() => getSettingsSnapshot(), {
      context: "customer.settings",
      loginNextPath: routes.customer.settings,
    }),
    getCallerReferralSnapshot().catch(() => null),
    listCallerFavoriteKitchens().catch(() => []),
  ]);

  if (!result.ok) {
    return (
      <AuthenticatedMarketplaceShell
        chromeMode="editorial"
        mobileHeader={{
          title: "Settings",
          backHref: routes.public.home,
          backLabel: "Back to home",
          showAccount: true,
        }}
      >
        <SsrLoadFallback
          kind={result.kind}
          title={
            result.kind === "forbidden" ? "Account access unavailable" : "Unable to load settings"
          }
          description={
            result.kind === "forbidden"
              ? "Your account profile is inactive or pending verification. Contact support if you need help."
              : "We could not load your notification and security settings right now. Please try again."
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const snapshot = result.data;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="editorial"
      mobileHeader={{
        title: "Settings",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <SettingsView
        snapshot={snapshot}
        favoriteKitchensSlot={<FavoriteKitchensCard initialKitchens={favoriteKitchens} />}
        referralSlot={referralSnapshot ? <ReferralCard snapshot={referralSnapshot} /> : null}
      />
    </AuthenticatedMarketplaceShell>
  );
}
