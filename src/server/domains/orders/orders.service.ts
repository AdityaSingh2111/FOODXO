// src/server/domains/orders/orders.service.ts
// Manages authorised order reads, state transitions, and customer cancellation policy checks.
import "server-only";

import { z } from "zod";

import { evaluateCustomerCancellation } from "@/lib/domain/policy.engine";
import { ORDER_STATUSES, canTransitionOrder } from "@/lib/domain/state-machines";
import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  expireUnpaidOrdersRpc,
  getKitchenByOwnerId,
  getOrderByIdWithItems,
  getScheduleWithItems,
  listCustomerOrders as listCustomerOrdersRepo,
  listCustomerOrderSummaries as listCustomerOrderSummariesRepo,
  listKitchenOrders as listKitchenOrdersRepo,
  listKitchenOrderSummaries as listKitchenOrderSummariesRepo,
  listOrderStatusHistory as listOrderStatusHistoryRepo,
  transitionOrderStatus as transitionOrderStatusRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";

import type { StateMachineActor } from "@/lib/domain/state-machines";
import type { AuthorizedActor } from "@/server/auth/authorize";
import type { Tables } from "@/server/data/database.types";
import type {
  CustomerOrderSummaryRow,
  ExpireUnpaidOrdersResult,
  KitchenOrderSummaryRow,
  OrderWithItems,
  TransitionOrderStatusResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const transitionOrderInputSchema = z.object({
  orderId: uuidSchema,
  toStatus: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(500).optional(),
});

const cancellationReasonSchema = z
  .string()
  .trim()
  .min(3, "Cancellation reason must be at least 3 characters.")
  .max(500, "Cancellation reason cannot exceed 500 characters.");

async function resolveTransitionEligibility(
  db: TypedSupabaseClient,
  actor: AuthorizedActor,
  order: OrderWithItems,
  toStatus: z.infer<typeof transitionOrderInputSchema>["toStatus"]
): Promise<void> {
  const isOwner = order.customer_id === actor.userId;
  const chefKitchen = actor.roles.includes("chef")
    ? await getKitchenByOwnerId(db, actor.userId)
    : null;
  const isChefOwner = chefKitchen?.id === order.kitchen_id;
  const isDeliveryOp = actor.roles.includes("delivery_operator");
  const isAdminRole = actor.roles.includes("admin");

  const nonAdminActors: StateMachineActor[] = [];
  if (isChefOwner) nonAdminActors.push("chef");
  if (isDeliveryOp) nonAdminActors.push("delivery_operator");
  if (isOwner) nonAdminActors.push("customer");

  const allowedByNonAdmin = nonAdminActors.some((role) =>
    canTransitionOrder(order.status, toStatus, role)
  );
  if (allowedByNonAdmin) {
    return;
  }

  if (isAdminRole && canTransitionOrder(order.status, toStatus, "admin")) {
    if (actor.aal !== "aal2") {
      throw new AppError(
        "MFA_REQUIRED",
        "Multi-factor authentication (aal2) verification is required for administrative transitions."
      );
    }
    return;
  }

  if (!isOwner && !isChefOwner && !isDeliveryOp && !(isAdminRole && actor.aal === "aal2")) {
    throw new AppError("FORBIDDEN", "You do not have permission to update this order.");
  }

  throw new AppError(
    "INVALID_STATE_TRANSITION",
    `Order transition from ${order.status} to ${toStatus} is not permitted.`
  );
}

/**
 * Lists recent orders belonging to the authenticated customer.
 */
export async function listCustomerOrders(
  client?: TypedSupabaseClient
): Promise<Tables<"orders">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  return listCustomerOrdersRepo(db, actor.userId);
}

/**
 * Lists recent orders belonging to the authenticated customer with kitchen and dish summaries.
 */
export async function listCustomerOrderSummaries(
  client?: TypedSupabaseClient
): Promise<CustomerOrderSummaryRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  return listCustomerOrderSummariesRepo(db, actor.userId);
}

/**
 * Lists chronological append-only status transitions after verifying order ownership/role access.
 */
export async function listAuthorizedOrderHistory(
  orderId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"order_status_history">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const order = await getAuthorizedOrderDetail(orderId, db);
  return listOrderStatusHistoryRepo(db, order.id);
}

/**
 * Lists orders for the authenticated chef's kitchen.
 */
export async function listChefKitchenOrders(
  client?: TypedSupabaseClient
): Promise<Tables<"orders">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  return listKitchenOrdersRepo(db, kitchen.id);
}

/**
 * Lists orders for the authenticated chef's kitchen projected with item summaries.
 */
export async function listChefOrderSummaries(client?: TypedSupabaseClient): Promise<{
  readonly kitchenName: string;
  readonly orders: KitchenOrderSummaryRow[];
}> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  const orders = await listKitchenOrderSummariesRepo(db, kitchen.id);
  return { kitchenName: kitchen.display_name, orders };
}

/**
 * Fetches an order + items after verifying customer ownership, chef kitchen ownership, or `aal2` admin.
 */
export async function getAuthorizedOrderDetail(
  orderId: string,
  client?: TypedSupabaseClient
): Promise<OrderWithItems> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const validatedId = uuidSchema.parse(orderId);

  const order = await getOrderByIdWithItems(db, validatedId);
  if (!order) {
    throw new AppError("NOT_FOUND", "Order not found.");
  }

  if (order.customer_id === actor.userId) {
    return order;
  }

  if (actor.roles.includes("admin") && actor.aal === "aal2") {
    return order;
  }

  if (actor.roles.includes("chef")) {
    const kitchen = await getKitchenByOwnerId(db, actor.userId);
    if (kitchen && kitchen.id === order.kitchen_id) {
      return order;
    }
  }

  throw new AppError("FORBIDDEN", "You do not have permission to access this order.");
}

/**
 * Validates actor role & order state-machine transition before executing the atomic transition RPC.
 */
export async function transitionOrderStatus(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<TransitionOrderStatusResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = transitionOrderInputSchema.parse(input);

  const order = await getOrderByIdWithItems(db, parsed.orderId);
  if (!order) {
    throw new AppError("NOT_FOUND", "Order not found.");
  }

  await resolveTransitionEligibility(db, actor, order, parsed.toStatus);

  return transitionOrderStatusRepo(db, {
    orderId: parsed.orderId,
    toStatus: parsed.toStatus,
    ...(parsed.reason !== undefined ? { reason: parsed.reason } : {}),
  });
}

/**
 * Cancels an order on behalf of its customer owner after enforcing `evaluateCustomerCancellation()`
 * cutoff & status rules for placed orders.
 */
export async function cancelCustomerOrder(
  orderId: string,
  reason: string,
  client?: TypedSupabaseClient
): Promise<TransitionOrderStatusResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const validatedOrderId = uuidSchema.parse(orderId);
  const validatedReason = cancellationReasonSchema.parse(reason);

  const order = await getOrderByIdWithItems(db, validatedOrderId);
  if (!order) {
    throw new AppError("NOT_FOUND", "Order not found.");
  }

  if (order.customer_id !== actor.userId) {
    throw new AppError("FORBIDDEN", "Only the customer who placed this order may cancel it.");
  }

  if (order.status !== "awaiting_payment") {
    const [effectiveConfig, schedule] = await Promise.all([
      getEffectiveRuntimeConfig(db),
      getScheduleWithItems(db, order.schedule_id),
    ]);

    const deliveryWindowStart = schedule
      ? new Date(schedule.delivery_window_start)
      : new Date(order.created_at);

    const decision = evaluateCustomerCancellation({
      orderStatus: order.status,
      cancelBeforeAccept: effectiveConfig.customerCancelBeforeAccept,
      cancelCutoffMinutes: effectiveConfig.customerCancelCutoffMinutes,
      now: new Date(),
      deliveryWindowStart,
    });

    if (!decision.ok) {
      throw new AppError(decision.error.code, decision.error.message, decision.error.details);
    }
  }

  return transitionOrderStatusRepo(db, {
    orderId: validatedOrderId,
    toStatus: "cancelled",
    reason: validatedReason,
  });
}

/**
 * Expires stale `awaiting_payment` orders whose UPI payment remains unsubmitted/rejected,
 * running exclusively with a privileged service-role client inside scheduled jobs.
 */
export async function expireUnpaidOrders(
  batchLimit = 50,
  client?: TypedSupabaseClient
): Promise<ExpireUnpaidOrdersResult> {
  const db = client ?? createServiceRoleClient();
  return expireUnpaidOrdersRpc(db, batchLimit);
}
