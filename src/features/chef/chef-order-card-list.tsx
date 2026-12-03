// src/features/chef/chef-order-card-list.tsx
// Renders filtered kitchen order tickets using ChefOrderTicket with 48px high-stakes chef actions.
"use client";

import { ShoppingBag } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { ChefOrderTicket } from "@/features/chef/chef-order-ticket";

import type { ChefOrderTicketLineItem } from "@/features/chef/chef-order-ticket";
import type { OrderStatus } from "@/lib/domain/state-machines";

export interface ChefOrderQueueItem {
  readonly id: string;
  readonly orderNumber: string;
  readonly kitchenName: string;
  readonly status: OrderStatus;
  readonly totalPaise: number;
  readonly itemCount: number;
  readonly itemSummary: string;
  readonly items?: readonly ChefOrderTicketLineItem[] | undefined;
  readonly customerName?: string | undefined;
  readonly deliveryArea?: string | undefined;
  readonly slotWindowLabel?: string | undefined;
  readonly createdAt: string;
}

export interface ChefOrderCardListProps {
  readonly orders: readonly ChefOrderQueueItem[];
  readonly busyOrderId: string | null;
  readonly onTransition: (orderId: string, toStatus: OrderStatus, deliveryPin?: string) => void;
  readonly onOpenReject: (order: ChefOrderQueueItem) => void;
}

/**
 * Renders kitchen-first order fulfilment tickets scoped strictly by `ORDER_TRANSITION_MAP`.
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
      {orders.map((order) => (
        <ChefOrderTicket
          key={order.id}
          id={order.id}
          orderNumber={order.orderNumber}
          status={order.status}
          totalPaise={order.totalPaise}
          createdAt={order.createdAt}
          slotWindowLabel={order.slotWindowLabel}
          customerName={order.customerName}
          deliveryArea={order.deliveryArea}
          items={order.items}
          itemSummary={order.itemSummary}
          isBusy={busyOrderId === order.id}
          onTransition={onTransition}
          onOpenReject={() => onOpenReject(order)}
        />
      ))}
    </div>
  );
}
