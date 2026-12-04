// src/app/orders/page.tsx
// Non-indexed authenticated customer orders list page using OrdersListContent and consumer-tab chrome.
import { SsrLoadFallback } from "@/components/patterns";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { OrdersListContent } from "@/features/orders/orders-list-content";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCustomerOrderSummaries } from "@/server/domains/orders/orders.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Your orders",
  description: "Track your meal orders, submit UPI UTR details, and view delivery updates.",
  canonicalPath: routes.customer.orders,
  noIndex: true,
});

/**
 * Authenticated customer order history list (`/orders`).
 */
export default async function CustomerOrdersPage() {
  await requireAuthenticatedUser(routes.customer.orders);
  const result = await loadProtectedSsr(() => listCustomerOrderSummaries(), {
    context: "customer.orders",
    loginNextPath: routes.customer.orders,
  });

  if (!result.ok) {
    return (
      <AuthenticatedMarketplaceShell
        chromeMode="consumer-tab"
        mobileHeader={{ title: "Your Orders", showAccount: true }}
      >
        <SsrLoadFallback
          kind={result.kind}
          title={
            result.kind === "forbidden"
              ? "Account access unavailable"
              : "Unable to load your orders"
          }
          description={
            result.kind === "forbidden"
              ? "Your account profile is inactive or pending verification. Contact support if you need help."
              : "We could not fetch your orders right now. Please try again in a moment."
          }
        />
      </AuthenticatedMarketplaceShell>
    );
  }

  const orders = result.data;

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="consumer-tab"
      mobileHeader={{ title: "Your Orders", showAccount: true }}
    >
      <OrdersListContent
        orders={orders.map((order) => ({
          id: order.id,
          orderNumber: order.order_number,
          status: order.status,
          grandTotalPaise: order.grand_total_paise,
          createdAt: order.created_at,
          kitchenName: order.kitchens?.display_name ?? "Home kitchen",
          kitchenSlug: order.kitchens?.slug ?? null,
          items: order.order_items.map((item) => ({
            menuItemId: item.menu_item_id,
            name: item.item_name_snapshot,
            quantity: item.quantity,
          })),
        }))}
      />
    </AuthenticatedMarketplaceShell>
  );
}
