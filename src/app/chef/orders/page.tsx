// src/app/chef/orders/page.tsx
// Non-indexed Chef order fulfilment queue route (/chef/orders).
import { ChefHat } from "lucide-react";

import { SsrLoadFallback } from "@/components/patterns";
import { EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ChefOrderQueue } from "@/features/chef/chef-order-queue";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatIstTimeRange } from "@/lib/utils/ist-format";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { listChefOrderSummaries } from "@/server/domains/orders/orders.service";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "Kitchen Orders",
  description: "Accept, prepare, and mark verified meal orders ready for pickup.",
  canonicalPath: routes.chef.orders,
  noIndex: true,
});

function extractRecipientAndArea(snapshot: unknown): {
  customerName?: string | undefined;
  deliveryArea?: string | undefined;
} {
  if (typeof snapshot !== "object" || snapshot === null) {
    return {};
  }
  const rec = snapshot as Record<string, unknown>; // Safe runtime narrowing over JSON snapshot column.
  const readStr = (key: string) =>
    typeof rec[key] === "string" && rec[key].trim().length > 0 ? rec[key].trim() : undefined;
  const customerName = readStr("recipient_name") ?? readStr("recipientName");
  const areaParts = [readStr("line1"), readStr("landmark"), readStr("pincode")].filter(
    (part): part is string => Boolean(part)
  );
  return {
    customerName,
    deliveryArea: areaParts.length > 0 ? areaParts.join(" · ") : undefined,
  };
}

/**
 * Chef orders page (`/chef/orders`).
 */
export default async function ChefOrdersPage() {
  const result = await loadProtectedSsr(() => listChefOrderSummaries(), {
    context: "chef.orders",
    loginNextPath: routes.chef.orders,
  });

  if (!result.ok) {
    if (result.kind === "not_found") {
      return (
        <EmptyState
          icon={<ChefHat className="size-5" />}
          title="Kitchen profile required"
          description="Your chef account must be linked to an approved kitchen to inspect orders."
        />
      );
    }
    return (
      <SsrLoadFallback
        kind={result.kind}
        title="Unable to load kitchen orders"
        description="We could not load incoming kitchen orders right now. Please try again."
        homeHref={routes.chef.dashboard}
        homeLabel="Chef overview"
      />
    );
  }

  const data = result.data;

  return (
    <ChefOrderQueue
      initialOrders={data.orders.map((order) => {
        const recipient = extractRecipientAndArea(order.delivery_address_snapshot);
        const schedule = order.menu_schedules;
        const slotWindowLabel = schedule
          ? `${schedule.meal_slot} · ${formatIstTimeRange(schedule.delivery_window_start, schedule.delivery_window_end)}`
          : undefined;
        return {
          id: order.id,
          orderNumber: order.order_number,
          kitchenName: data.kitchenName,
          status: order.status,
          totalPaise: order.grand_total_paise,
          itemCount: order.order_items.reduce((sum, item) => sum + item.quantity, 0),
          itemSummary: order.order_items
            .map((item) => `${item.item_name_snapshot} ×${item.quantity}`)
            .join(", "),
          items: order.order_items.map((item) => ({
            name: item.item_name_snapshot,
            quantity: item.quantity,
          })),
          customerName: recipient.customerName,
          deliveryArea: recipient.deliveryArea,
          slotWindowLabel,
          createdAt: order.created_at,
        };
      })}
    />
  );
}
