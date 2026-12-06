// src/server/domains/orders/order-notifications.ts
// Non-blocking order placement and status transition notification emitters for customers and chefs.
import "server-only";

import { routes } from "@/config/routes";
import { getKitchenOwnerProfileId } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";

import type { Enums } from "@/server/data/database.types";
import type { OrderWithItems } from "@/server/data/repositories";

function buildCustomerOrderStatusCopy(
  orderNumber: string,
  toStatus: Enums<"order_status">
): { readonly title: string; readonly body: string; readonly sendEmail: boolean } {
  switch (toStatus) {
    case "accepted":
      return {
        title: `Order accepted — ${orderNumber}`,
        body: `Your home kitchen accepted order ${orderNumber} and will begin prep shortly.`,
        sendEmail: true,
      };
    case "preparing":
      return {
        title: `Cooking started — ${orderNumber}`,
        body: `The kitchen has started freshly preparing your order ${orderNumber}.`,
        sendEmail: false,
      };
    case "ready_for_pickup":
      return {
        title: `Order ready — ${orderNumber}`,
        body: `Order ${orderNumber} is packed and ready for dispatch.`,
        sendEmail: false,
      };
    case "out_for_delivery":
      return {
        title: `Out for delivery — ${orderNumber}`,
        body: `Order ${orderNumber} is on the way to your delivery address.`,
        sendEmail: true,
      };
    case "delivered":
      return {
        title: `Order delivered — ${orderNumber}`,
        body: `Order ${orderNumber} has been delivered. Enjoy your home-cooked meal!`,
        sendEmail: true,
      };
    case "rejected":
      return {
        title: `Order rejected — ${orderNumber}`,
        body: `Your kitchen could not fulfil order ${orderNumber}. Check order details for next steps.`,
        sendEmail: true,
      };
    case "cancelled":
      return {
        title: `Order cancelled — ${orderNumber}`,
        body: `Order ${orderNumber} has been cancelled and reserved portions were released.`,
        sendEmail: true,
      };
    default:
      return {
        title: `Order updated — ${orderNumber}`,
        body: `Order ${orderNumber} moved to ${toStatus.replaceAll("_", " ")}.`,
        sendEmail: false,
      };
  }
}

/** Dispatches non-blocking notifications after an order placement or status change. */
export async function notifyOrderTransition(params: {
  readonly order: OrderWithItems;
  readonly fromStatus: string;
  readonly toStatus: Enums<"order_status">;
  readonly actorUserId: string;
}): Promise<void> {
  const { order, fromStatus, toStatus, actorUserId } = params;
  const copy = buildCustomerOrderStatusCopy(order.order_number, toStatus);
  const isMandatory = toStatus === "rejected" || toStatus === "cancelled";

  await tryDispatchNotification({
    userId: order.customer_id,
    category: "order",
    title: copy.title,
    body: copy.body,
    actionUrl: routes.customer.orderDetail(order.id),
    dedupeKey: `order:${order.id}:status:${toStatus}`,
    emailIdempotencyKey: `notify-order:${order.id}:${fromStatus}:${toStatus}`,
    metadata: {
      order_id: order.id,
      order_number: order.order_number,
      to_status: toStatus,
    },
    sendEmail: copy.sendEmail,
    emailTemplateKey: "order_status_updated",
    ...(isMandatory ? { mandatoryTransactional: true } : {}),
  });

  // Notify kitchen owner privately when a customer cancels an active order.
  if (toStatus === "cancelled" && actorUserId === order.customer_id) {
    try {
      const svc = createServiceRoleClient();
      const owner = await getKitchenOwnerProfileId(svc, order.kitchen_id);
      if (owner && owner.ownerProfileId !== actorUserId) {
        await tryDispatchNotification(
          {
            userId: owner.ownerProfileId,
            category: "order",
            title: `Order cancelled by customer — ${order.order_number}`,
            body: `Customer cancelled order ${order.order_number}. Reserved items were returned to stock.`,
            actionUrl: routes.chef.orders,
            dedupeKey: `chef-order-cancelled:${order.id}`,
            metadata: {
              order_id: order.id,
              order_number: order.order_number,
              to_status: "cancelled",
            },
            sendEmail: true,
            emailTemplateKey: "order_status_updated",
          },
          { serviceClient: svc }
        );
      }
    } catch {
      // Non-blocking fallback when service role is unavailable in isolated unit tests.
    }
  }
}
