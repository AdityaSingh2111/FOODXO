// src/app/chef/payouts/page.tsx
// Non-indexed role-gated Chef earnings & settlement ledger page (/chef/payouts).
import { ChefHat } from "lucide-react";

import { SsrLoadFallback } from "@/components/patterns";
import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefPayoutsView } from "@/features/chef/chef-payouts-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getChefPayoutSummary } from "@/server/domains/settlements/payouts.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Earnings & Payouts",
  description: "Inspect unsettled kitchen earnings, commission rates, and bank payout settlements.",
  canonicalPath: routes.chef.payouts,
  noIndex: true,
});

/** Self-serve Chef Earnings & Payout Settlement Ledger (`/chef/payouts`). */
export default async function ChefPayoutsPage() {
  const result = await loadProtectedSsr(() => getChefPayoutSummary(), {
    context: "chef.payouts",
    loginNextPath: routes.chef.payouts,
  });

  if (!result.ok) {
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load earnings & payouts"
        description="We could not retrieve your settlement summary right now. Please try again."
        homeHref={routes.chef.dashboard}
        homeLabel="Chef overview"
      />
    );
  }

  const summary = result.data;
  if (!summary) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="Kitchen payouts unavailable"
        description="Complete kitchen onboarding to track unsettled balances and bank settlements."
      />
    );
  }

  return <ChefPayoutsView summary={summary} />;
}
