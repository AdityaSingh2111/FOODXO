// src/app/chef/page.tsx
// Non-indexed Chef portal overview page with live order-acceptance toggle and operational counts.
import { ChefHat, IndianRupee } from "lucide-react";
import Link from "next/link";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefKycUploader } from "@/features/chef/chef-kyc-uploader";
import { ChefVerificationSummaryCard } from "@/features/chef/chef-verification-summary-card";
import { KitchenStatusCard } from "@/features/chef/kitchen-status-card";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getChefOverviewSnapshot } from "@/server/orchestrators/chef-overview.orchestrator";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Chef Overview",
  description: "Monitor incoming orders, active schedules, and live kitchen availability.",
  canonicalPath: routes.chef.dashboard,
  noIndex: true,
});

/**
 * Chef workspace home (`/chef`).
 */
export default async function ChefOverviewPage() {
  let overview: Awaited<ReturnType<typeof getChefOverviewSnapshot>> = null;
  try {
    overview = await getChefOverviewSnapshot();
  } catch {
    overview = null;
  }

  if (!overview) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="No kitchen profile registered yet"
        description="Contact marketplace operations to complete onboarding for your home kitchen."
      />
    );
  }

  const {
    kitchen,
    activeSchedulesCount,
    placedOrdersCount,
    isMissingDocs,
    hasPendingRequest,
    hasRejectedRequest,
  } = overview;

  return (
    <div className="space-y-0 lg:space-y-6">
      <h1 className="font-display text-text-primary sr-only text-2xl font-bold tracking-tight sm:text-3xl lg:not-sr-only">
        Kitchen overview
      </h1>

      <div className="space-y-4 sm:space-y-6">
        <section aria-labelledby="chef-overview-status-heading">
          <h2 id="chef-overview-status-heading" className="sr-only">
            Operational metrics and availability toggle
          </h2>
          <KitchenStatusCard
            displayName={kitchen.display_name}
            slug={kitchen.slug}
            approvalStatus={kitchen.status}
            fssaiNumber={kitchen.fssai_number}
            initialAcceptingOrders={kitchen.is_accepting_orders}
            activeSchedulesCount={activeSchedulesCount}
            pendingPlacedOrdersCount={placedOrdersCount}
          />
        </section>

        <section aria-labelledby="chef-earnings-card-heading">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <CardTitle id="chef-earnings-card-heading" className="text-base">
                  Earnings &amp; Payouts
                </CardTitle>
                <CardDescription>
                  Review unsettled meal earnings, commission deductions, and bank UTR settlements.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="lg" className="min-h-[48px]">
                <Link href={routes.chef.payouts}>
                  <IndianRupee aria-hidden="true" className="size-4" />
                  <span>View Earnings &amp; Payouts</span>
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="sr-only">Payout ledger navigation</CardContent>
          </Card>
        </section>

        {kitchen.status === "approved" ? (
          <section aria-labelledby="chef-verification-summary-heading">
            <h2 id="chef-verification-summary-heading" className="sr-only">
              Profile, Docs and Verification
            </h2>
            <ChefVerificationSummaryCard
              kitchenName={kitchen.display_name}
              isVerifiedChef={Boolean(kitchen.is_verified_chef)}
              coverImageUrl={kitchen.cover_image_url}
              hasPendingRequest={hasPendingRequest}
              hasRejectedRequest={hasRejectedRequest}
              isMissingDocs={isMissingDocs}
            />
          </section>
        ) : (
          <section aria-labelledby="chef-kyc-heading">
            <h2 id="chef-kyc-heading" className="sr-only">
              Compliance and KYC document uploads
            </h2>
            <ChefKycUploader kitchenName={kitchen.display_name} />
          </section>
        )}
      </div>
    </div>
  );
}
