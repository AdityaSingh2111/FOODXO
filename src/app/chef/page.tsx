// src/app/chef/page.tsx
// Non-indexed Chef portal overview page with live order-acceptance toggle and operational counts.
import { ChefHat } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefKycUploader } from "@/features/chef/chef-kyc-uploader";
import { KitchenCoverUploader } from "@/features/chef/kitchen-cover-uploader";
import { KitchenStatusCard } from "@/features/chef/kitchen-status-card";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublishedKitchenSchedules } from "@/server/domains/catalog/catalog.service";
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

  const [schedules, orders] = await Promise.all([
    listPublishedKitchenSchedules(kitchen.id),
    listChefKitchenOrders(),
  ]);

  const placedCount = orders.filter((order) => order.status === "placed").length;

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

        {kitchen.status === "approved" ? (
          <section aria-labelledby="chef-workspace-cover-heading">
            <h2 id="chef-workspace-cover-heading" className="sr-only">
              Home Kitchen Workspace photo
            </h2>
            <KitchenCoverUploader
              kitchenName={kitchen.display_name}
              initialCoverUrl={kitchen.cover_image_url}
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
