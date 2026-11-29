// src/app/orders/page.tsx
// Non-indexed authenticated customer orders list page using OrderSummaryCard.
import { Receipt } from "lucide-react";
import Link from "next/link";

import { OrderSummaryCard } from "@/components/patterns";
import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ReorderButton } from "@/features/orders/reorder-button";
import { buildPageMetadata } from "@/lib/seo/metadata";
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
  const orders = await listCustomerOrderSummaries();

  return (
    <AuthenticatedMarketplaceShell>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            Your orders
          </h1>
          <p className="text-text-secondary text-sm">
            Review order status updates, complete manual UPI UTR submission, or manage
            cancellations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="md">
            <Link href={routes.customer.subscriptions}>My Tiffins</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.kitchens}>Order again</Link>
          </Button>
        </div>
      </header>

      <section aria-labelledby="customer-orders-list-heading">
        <h2 id="customer-orders-list-heading" className="sr-only">
          Order history
        </h2>
        {orders.length === 0 ? (
          <EmptyState
            icon={<Receipt className="size-5" />}
            title="No orders yet"
            description="Explore neighbourhood home kitchens to place your first pre-scheduled meal order."
            action={
              <Button asChild size="md">
                <Link href={routes.public.kitchens}>Browse kitchens</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {orders.map((order) => {
              const totalItems = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
              const itemSummary = order.order_items
                .map((item) => `${item.item_name_snapshot} ×${item.quantity}`)
                .join(", ");
              const canReorder =
                (order.status === "delivered" ||
                  order.status === "completed" ||
                  order.status === "cancelled" ||
                  order.status === "expired") &&
                Boolean(order.kitchens?.slug) &&
                order.order_items.length > 0;

              return (
                <OrderSummaryCard
                  key={order.id}
                  orderNumber={order.order_number}
                  kitchenName={order.kitchens?.display_name ?? "Home kitchen"}
                  itemCount={totalItems}
                  itemSummary={itemSummary || undefined}
                  status={order.status}
                  totalPaise={order.grand_total_paise}
                  createdAt={order.created_at}
                  href={routes.customer.orderDetail(order.id)}
                  action={
                    canReorder && order.kitchens?.slug ? (
                      <ReorderButton
                        kitchenSlug={order.kitchens.slug}
                        items={order.order_items.map((item) => ({
                          menuItemId: item.menu_item_id,
                          name: item.item_name_snapshot,
                          quantity: item.quantity,
                        }))}
                      />
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
