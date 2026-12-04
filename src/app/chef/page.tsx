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
import { logSafeSsrWarning } from "@/server/auth/safe-ssr-load";
import { listPublishedKitchenSchedules } from "@/server/domains/catalog/catalog.service";
import { getChefPrivateProfileAndPendingRequest } from "@/server/domains/kitchens/chef-verification.service";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";
import { listChefKitchenOrders } from "@/server/domains/orders/orders.service";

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
  let kitchen: Awaited<ReturnType<typeof getChefOwnKitchen>> | null = null;
  try {
    kitchen = await getChefOwnKitchen();
  } catch {
    kitchen = null;
  }

  if (!kitchen) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="No kitchen profile registered yet"
        description="Contact marketplace operations to complete onboarding for your home kitchen."
      />
    );
  }

  const [schedules, orders, verificationState] = await Promise.all([
    listPublishedKitchenSchedules(kitchen.id).catch((err) => {
      logSafeSsrWarning("chef.overview.schedules", err);
      return [];
    }),
    listChefKitchenOrders().catch((err) => {
      logSafeSsrWarning("chef.overview.orders", err);
      return [];
    }),
    getChefPrivateProfileAndPendingRequest().catch(() => null),
  ]);

  const placedCount = orders.filter((order) => order.status === "placed").length;
  const profile = verificationState?.privateProfile ?? null;
  const isMissingDocs =
    !profile || !profile.kycDocKey || !profile.fssaiDocKey || !kitchen.cover_image_url;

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
            activeSchedulesCount={schedules.length}
            pendingPlacedOrdersCount={placedCount}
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
              hasPendingRequest={Boolean(verificationState?.pendingRequest)}
              hasRejectedRequest={Boolean(
                verificationState?.latestRejectedRequest && !verificationState.pendingRequest
              )}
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
