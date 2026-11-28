// src/app/chef/orders/page.tsx
// Non-indexed Chef order fulfilment queue route (/chef/orders).
import { ChefHat } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefOrderQueue } from "@/features/chef/chef-order-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listChefOrderSummaries } from "@/server/domains/orders/orders.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Kitchen Orders",
  description: "Accept, prepare, and mark verified meal orders ready for pickup.",
  canonicalPath: routes.chef.orders,
  noIndex: true,
});

/**
 * Chef orders page (`/chef/orders`).
 */
export default async function ChefOrdersPage() {
  let data: Awaited<ReturnType<typeof listChefOrderSummaries>> | null = null;
  try {
    data = await listChefOrderSummaries();
  } catch {
    data = null;
  }

  if (!data) {
    return (
      <EmptyState
        icon={<ChefHat className="size-5" />}
        title="Kitchen profile required"
        description="Your chef account must be linked to an approved kitchen to inspect orders."
      />
    );
  }

  return (
    <ChefOrderQueue
      initialOrders={data.orders.map((order) => ({
        id: order.id,
        orderNumber: order.order_number,
        kitchenName: data.kitchenName,
        status: order.status,
        totalPaise: order.grand_total_paise,
        itemCount: order.order_items.reduce((sum, item) => sum + item.quantity, 0),
        itemSummary: order.order_items
          .map((item) => `${item.item_name_snapshot} ×${item.quantity}`)
          .join(", "),
        createdAt: order.created_at,
      }))}
    />
  );
}
