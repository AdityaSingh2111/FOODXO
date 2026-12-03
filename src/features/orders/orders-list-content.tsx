// src/features/orders/orders-list-content.tsx
// Responsive customer orders hub hiding duplicated mobile header chrome so Active/Past cards start immediately.
import { Receipt } from "lucide-react";
import Link from "next/link";

import { OrderSummaryCard } from "@/components/patterns";
import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { ReorderButton } from "@/features/orders/reorder-button";
import { ACTIVE_CUSTOMER_ORDER_STATUSES } from "@/lib/domain/state-machines";

import type { OrderStatus } from "@/lib/domain/state-machines";

export interface CustomerOrderListItemView {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly grandTotalPaise: number;
  readonly createdAt: string;
  readonly kitchenName: string;
  readonly kitchenSlug: string | null;
  readonly items: ReadonlyArray<{
    readonly menuItemId: string;
    readonly name: string;
    readonly quantity: number;
  }>;
}

export interface OrdersListContentProps {
  readonly orders: readonly CustomerOrderListItemView[];
}

const ACTIVE_STATUS_SET = new Set<string>(ACTIVE_CUSTOMER_ORDER_STATUSES);

function renderCustomerOrderCard(order: CustomerOrderListItemView) {
  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const itemSummary = order.items.map((item) => `${item.name} ×${item.quantity}`).join(", ");
  const isAwaitingPayment = order.status === "awaiting_payment";
  const canReorder =
    (order.status === "delivered" ||
      order.status === "completed" ||
      order.status === "cancelled" ||
      order.status === "expired") &&
    Boolean(order.kitchenSlug) &&
    order.items.length > 0;

  return (
    <OrderSummaryCard
      key={order.id}
      orderNumber={order.orderNumber}
      kitchenName={order.kitchenName}
      itemCount={totalItems}
      itemSummary={itemSummary || undefined}
      status={order.status}
      totalPaise={order.grandTotalPaise}
      createdAt={order.createdAt}
      href={routes.customer.orderDetail(order.id)}
      hrefLabel={isAwaitingPayment ? "View payment details" : "Track order"}
      action={
        isAwaitingPayment ? (
          <Button asChild size="md">
            <Link href={routes.customer.orderDetail(order.id)}>Finish UPI Payment</Link>
          </Button>
        ) : canReorder && order.kitchenSlug ? (
          <ReorderButton orderId={order.id} kitchenSlug={order.kitchenSlug} items={order.items} />
        ) : undefined
      }
    />
  );
}

/** Renders `/orders` list body without duplicate mobile chrome above the first order card. */
export function OrdersListContent({ orders }: OrdersListContentProps) {
  const activeOrders = orders.filter((order) => ACTIVE_STATUS_SET.has(order.status));
  const pastOrders = orders.filter((order) => !ACTIVE_STATUS_SET.has(order.status));

  return (
    <div className="space-y-0 lg:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-text-primary sr-only text-2xl font-bold tracking-tight sm:text-3xl lg:not-sr-only">
            Your orders
          </h1>
          <p className="text-text-secondary hidden text-sm lg:block">
            Track live kitchen preparation, finish UPI payments, or reorder past meals.
          </p>
        </div>

        <div className="hidden flex-wrap items-center gap-2 lg:flex">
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
        <div className="space-y-4 sm:space-y-6">
          {activeOrders.length > 0 ? (
            <section
              aria-labelledby="active-orders-heading"
              className="border-primary/20 bg-primary-subtle/25 space-y-2.5 rounded-[var(--card-radius)] border p-3 sm:space-y-3 sm:p-5"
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
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                {activeOrders.map((order) => renderCustomerOrderCard(order))}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="past-orders-heading" className="space-y-2.5 sm:space-y-3">
            <h2
              id="past-orders-heading"
              className="font-display text-text-primary text-base font-bold sm:text-lg"
            >
              Past Orders
            </h2>
            {pastOrders.length === 0 ? (
              <p className="text-text-secondary text-sm">No completed or past orders yet.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                {pastOrders.map((order) => renderCustomerOrderCard(order))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
