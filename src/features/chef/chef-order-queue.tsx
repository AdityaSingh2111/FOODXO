// src/features/chef/chef-order-queue.tsx
// Chef order fulfilment queue enforcing strict ORDER_TRANSITION_MAP actions with 48px buttons.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  ConfirmDialog,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
} from "@/components/ui";
import { ChefOrderCardList } from "@/features/chef/chef-order-card-list";
import { transitionOrderStatusAction } from "@/server/actions/orders.actions";

import type { ChefOrderQueueItem } from "@/features/chef/chef-order-card-list";
import type { OrderStatus } from "@/lib/domain/state-machines";

export type { ChefOrderQueueItem };

export interface ChefOrderQueueProps {
  readonly initialOrders: readonly ChefOrderQueueItem[];
}

/**
 * Displays verified orders for the chef's kitchen grouped by workflow stage,
 * surfacing only `ORDER_TRANSITION_MAP`-valid next actions with 48px touch targets.
 */
export function ChefOrderQueue({ initialOrders }: ChefOrderQueueProps) {
  const router = useRouter();
  const [orders, setOrders] = useState<readonly ChefOrderQueueItem[]>(initialOrders);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ChefOrderQueueItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  async function executeTransition(
    orderId: string,
    toStatus: OrderStatus,
    reason?: string,
    deliveryPin?: string
  ) {
    setBusyOrderId(orderId);
    try {
      const result = await transitionOrderStatusAction({
        orderId,
        toStatus,
        ...(reason ? { reason } : {}),
        ...(deliveryPin ? { deliveryPin } : {}),
      });

      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }

      setOrders((prev) =>
        prev.map((item) => (item.id === orderId ? { ...item, status: toStatus } : item))
      );
      toast.success(`Order updated to ${toStatus.replaceAll("_", " ")}.`);
      router.refresh();
      return true;
    } catch {
      toast.error("Unable to update order status right now.");
      return false;
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) {
      return;
    }
    const trimmed = rejectReason.trim();
    if (trimmed.length < 3) {
      setRejectError("Enter a brief rejection reason (at least 3 characters).");
      return;
    }
    setRejectError(null);
    const ok = await executeTransition(rejectTarget.id, "rejected", trimmed);
    if (ok) {
      setRejectTarget(null);
      setRejectReason("");
    }
  }

  const placedOrders = orders.filter((o) => o.status === "placed");
  const activeKitchenOrders = orders.filter(
    (o) =>
      o.status === "accepted" ||
      o.status === "preparing" ||
      o.status === "ready_for_pickup" ||
      o.status === "out_for_delivery"
  );
  const historyOrders = orders.filter(
    (o) =>
      o.status === "delivered" ||
      o.status === "completed" ||
      o.status === "rejected" ||
      o.status === "cancelled" ||
      o.status === "expired" ||
      o.status === "delivery_failed"
  );

  const tabBuckets: { value: string; items: readonly ChefOrderQueueItem[] }[] = [
    { value: "all", items: orders },
    { value: "placed", items: placedOrders },
    { value: "active", items: activeKitchenOrders },
    { value: "history", items: historyOrders },
  ];

  return (
    <div className="space-y-3 sm:space-y-5">
      <div>
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Kitchen order queue
        </h1>
        <p className="text-text-secondary hidden text-sm sm:block">
          Accept new placed orders promptly and advance meals cleanly through preparation.
        </p>
      </div>

      <section aria-labelledby="chef-orders-tabs-heading">
        <h2 id="chef-orders-tabs-heading" className="sr-only">
          Filter orders by kitchen stage
        </h2>

        <Tabs defaultValue="all">
          <TabsList className="-mx-4 flex h-auto w-auto scrollbar-none flex-nowrap justify-start gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            <TabsTrigger value="all" className="min-h-[var(--control-hit-size)] shrink-0">
              All ({orders.length})
            </TabsTrigger>
            <TabsTrigger value="placed" className="min-h-[var(--control-hit-size)] shrink-0">
              New ({placedOrders.length})
            </TabsTrigger>
            <TabsTrigger value="active" className="min-h-[var(--control-hit-size)] shrink-0">
              In Kitchen ({activeKitchenOrders.length})
            </TabsTrigger>
            <TabsTrigger value="history" className="min-h-[var(--control-hit-size)] shrink-0">
              History ({historyOrders.length})
            </TabsTrigger>
          </TabsList>

          {tabBuckets.map((bucket) => (
            <TabsContent key={bucket.value} value={bucket.value}>
              <ChefOrderCardList
                orders={bucket.items}
                busyOrderId={busyOrderId}
                onTransition={(id, status, deliveryPin) =>
                  void executeTransition(id, status, undefined, deliveryPin)
                }
                onOpenReject={setRejectTarget}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>

      <ConfirmDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setRejectError(null);
          }
        }}
        title={rejectTarget ? `Reject order ${rejectTarget.orderNumber}?` : "Reject order?"}
        description="Rejecting releases scheduled inventory and notifies customer support for manual refund review."
        confirmLabel="Reject order"
        tone="destructive"
        isLoading={rejectTarget !== null && busyOrderId === rejectTarget.id}
        onConfirm={() => {
          void handleConfirmReject();
        }}
      >
        <div className="space-y-2">
          <label
            htmlFor="chef-reject-reason"
            className="text-text-primary block text-sm font-medium"
          >
            Rejection reason
          </label>
          <Textarea
            id="chef-reject-reason"
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value);
              if (rejectError) setRejectError(null);
            }}
            error={Boolean(rejectError)}
            placeholder="Ingredient shortage or kitchen capacity constraint"
          />
          {rejectError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {rejectError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
