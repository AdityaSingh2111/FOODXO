// src/app/orders/page.tsx
// Non-indexed authenticated customer orders list page using OrderSummaryCard.
import { Receipt } from "lucide-react";
import Link from "next/link";

import { OrderSummaryCard } from "@/components/patterns";
import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { ReorderButton } from "@/features/orders/reorder-button";
import { ACTIVE_CUSTOMER_ORDER_STATUSES } from "@/lib/domain/state-machines";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { requireAuthenticatedUser } from "@/server/auth/session";
import { listCustomerOrderSummaries } from "@/server/domains/orders/orders.service";

import type { Metadata } from "next";

type CustomerOrderSummaryItem = Awaited<ReturnType<typeof listCustomerOrderSummaries>>[number];

export const dynamic = "force-dynamic";

const ACTIVE_STATUS_SET = new Set<string>(ACTIVE_CUSTOMER_ORDER_STATUSES);

function renderCustomerOrderCard(order: CustomerOrderSummaryItem) {
  const totalItems = order.order_items.reduce((sum, item) => sum + item.quantity, 0);
  const itemSummary = order.order_items
    .map((item) => `${item.item_name_snapshot} ×${item.quantity}`)
    .join(", ");
  const isAwaitingPayment = order.status === "awaiting_payment";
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
      hrefLabel={isAwaitingPayment ? "View payment details" : "Track order"}
      action={
        isAwaitingPayment ? (
          <Button asChild size="md">
            <Link href={routes.customer.orderDetail(order.id)}>Finish UPI Payment</Link>
          </Button>
        ) : canReorder && order.kitchens?.slug ? (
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
}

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
  const activeOrders = orders.filter((order) => ACTIVE_STATUS_SET.has(order.status));
  const pastOrders = orders.filter((order) => !ACTIVE_STATUS_SET.has(order.status));

  return (
    <AuthenticatedMarketplaceShell
      chromeMode="consumer-tab"
      mobileHeader={{ title: "Your Orders", showAccount: true }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            Your orders
          </h1>
          <p className="text-text-secondary text-sm">
            Track live kitchen preparation, finish UPI payments, or reorder past meals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="md">
            <Link href={routes.customer.subscriptions}>My Tiffins</Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={routes.public.kitchens}>Browse kitchens</Link>
          </Button>
        </div>
      </header>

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
        <div className="space-y-6">
          {activeOrders.length > 0 ? (
            <section
              aria-labelledby="active-orders-heading"
              className="border-primary/20 bg-primary-subtle/25 space-y-3 rounded-[var(--card-radius)] border p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="active-orders-heading"
                  className="font-display text-text-primary text-base font-bold sm:text-lg"
                >
                  Active Orders
                </h2>
                <span className="text-text-secondary text-xs font-semibold tabular-nums">
                  {activeOrders.length} active
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {activeOrders.map((order) => renderCustomerOrderCard(order))}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="past-orders-heading" className="space-y-3">
            <h2
              id="past-orders-heading"
              className="font-display text-text-primary text-base font-bold sm:text-lg"
            >
              Past Orders
            </h2>
            {pastOrders.length === 0 ? (
              <p className="text-text-secondary text-sm">No completed or past orders yet.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {pastOrders.map((order) => renderCustomerOrderCard(order))}
              </div>
            )}
          </section>
        </div>
      )}
    </AuthenticatedMarketplaceShell>
  );
}
