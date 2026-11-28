// src/features/chef/chef-order-card-list.tsx
// Renders filtered kitchen order cards with strictly valid ORDER_TRANSITION_MAP chef actions.
"use client";

import { ShoppingBag } from "lucide-react";

import { OrderSummaryCard } from "@/components/patterns";
import { Button, EmptyState } from "@/components/ui";
import { canTransitionOrder } from "@/lib/domain/state-machines";

import type { OrderStatus } from "@/lib/domain/state-machines";

export interface ChefOrderQueueItem {
  readonly id: string;
  readonly orderNumber: string;
  readonly kitchenName: string;
  readonly status: OrderStatus;
  readonly totalPaise: number;
  readonly itemCount: number;
  readonly itemSummary: string;
  readonly createdAt: string;
}

export interface ChefOrderCardListProps {
  readonly orders: readonly ChefOrderQueueItem[];
  readonly busyOrderId: string | null;
  readonly onTransition: (orderId: string, toStatus: OrderStatus) => void;
  readonly onOpenReject: (order: ChefOrderQueueItem) => void;
}

/**
 * Renders order summary cards with 48px high-stakes chef action controls scoped strictly
 * by `canTransitionOrder(order.status, target, "chef")`.
 */
export function ChefOrderCardList({
  orders,
  busyOrderId,
  onTransition,
  onOpenReject,
}: ChefOrderCardListProps) {
  if (orders.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="size-5" />}
        title="No orders in this view"
        description="Orders verified for your kitchen will appear here automatically."
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {orders.map((order) => {
        const isBusy = busyOrderId === order.id;
        const canAccept = canTransitionOrder(order.status, "accepted", "chef");
        const canReject = canTransitionOrder(order.status, "rejected", "chef");
        const canPrepare = canTransitionOrder(order.status, "preparing", "chef");
        const canReady = canTransitionOrder(order.status, "ready_for_pickup", "chef");

        const actionSlot =
          canAccept || canReject || canPrepare || canReady ? (
            <div className="flex flex-wrap gap-2">
              {canAccept ? (
                <Button
                  type="button"
                  size="lg"
                  isLoading={isBusy}
                  onClick={() => onTransition(order.id, "accepted")}
                >
                  Accept
                </Button>
              ) : null}
              {canReject ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  disabled={isBusy}
                  onClick={() => onOpenReject(order)}
                >
                  Reject
                </Button>
              ) : null}
              {canPrepare ? (
                <Button
                  type="button"
                  size="lg"
                  isLoading={isBusy}
                  onClick={() => onTransition(order.id, "preparing")}
                >
                  Start Preparing
                </Button>
              ) : null}
              {canReady ? (
                <Button
                  type="button"
                  size="lg"
                  isLoading={isBusy}
                  onClick={() => onTransition(order.id, "ready_for_pickup")}
                >
                  Mark Ready for Pickup
                </Button>
              ) : null}
            </div>
          ) : undefined;

        return (
          <OrderSummaryCard
            key={order.id}
            orderNumber={order.orderNumber}
            kitchenName={order.kitchenName}
            itemCount={order.itemCount}
            itemSummary={order.itemSummary || undefined}
            status={order.status}
            totalPaise={order.totalPaise}
            createdAt={order.createdAt}
            action={actionSlot}
          />
        );
      })}
    </div>
  );
}
