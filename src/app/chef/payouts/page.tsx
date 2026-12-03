// src/app/chef/payouts/page.tsx
// Non-indexed role-gated Chef earnings & settlement ledger page (/chef/payouts).
import { ChefHat } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefPayoutsView } from "@/features/chef/chef-payouts-view";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  let summary = null;
  try {
    summary = await getChefPayoutSummary();
  } catch {
    summary = null;
  }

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
