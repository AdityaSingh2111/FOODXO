// src/app/settings/page.tsx
// Non-indexed authenticated /settings page for Push notifications, channel prefs, security, and DPDP data tools.
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ReferralCard } from "@/features/settings/referral-card";
import { SettingsView } from "@/features/settings/settings-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { getCallerReferralSnapshot } from "@/server/domains/identity/referrals.service";
import { getSettingsSnapshot } from "@/server/domains/identity/settings.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Settings",
  description:
    "Manage push alerts, notification preferences, two-factor security, and privacy rights.",
  canonicalPath: routes.customer.settings,
  noIndex: true,
});

/** Authenticated `/settings` page for customers and home chefs. */
export default async function SettingsPage() {
  await requireAuthenticatedUser(routes.customer.settings);
  const [snapshot, referralSnapshot] = await Promise.all([
    getSettingsSnapshot(),
    getCallerReferralSnapshot().catch(() => null),
  ]);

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
        referralSlot={referralSnapshot ? <ReferralCard snapshot={referralSnapshot} /> : null}
      />
    </AuthenticatedMarketplaceShell>
  );
}
