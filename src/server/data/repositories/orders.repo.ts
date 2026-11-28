// src/server/data/repositories/orders.repo.ts
// Thin typed repository wrapping order lifecycle queries and atomic reservation/transition RPCs.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Enums, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ReserveOrderItemInput {
  readonly menuScheduleItemId: string;
  readonly quantity: number;
}

export interface ReserveAndCreateOrderInput {
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly addressId: string;
  readonly items: readonly ReserveOrderItemInput[];
  readonly idempotencyKey: string;
}

const reserveAndCreateOrderSchema = z.object({
  order_id: z.string(),
  order_number: z.string(),
  invoice_number: z.string(),
  status: z.string(),
  payment_id: z.string(),
  payment_status: z.string(),
  subtotal_paise: z.number(),
  packaging_fee_paise: z.number(),
  delivery_fee_paise: z.number(),
  discount_paise: z.number(),
  food_tax_paise: z.number(),
  delivery_tax_paise: z.number(),
  grand_total_paise: z.number(),
  platform_fee_paise: z.number(),
  kitchen_net_paise: z.number(),
  expires_at: z.string().nullable(),
  idempotent_replay: z.boolean(),
});

export type ReserveAndCreateOrderResult = z.infer<typeof reserveAndCreateOrderSchema>;

export interface TransitionOrderStatusInput {
  readonly orderId: string;
  readonly toStatus: Enums<"order_status">;
  readonly reason?: string | null | undefined;
}

const transitionOrderStatusSchema = z.object({
  order_id: z.string(),
  from_status: z.string(),
  status: z.string(),
  actor_role: z.string(),
});

export type TransitionOrderStatusResult = z.infer<typeof transitionOrderStatusSchema>;

const expireUnpaidOrdersSchema = z.object({
  expired_count: z.number(),
  expired_order_ids: z.array(z.string()),
});

export type ExpireUnpaidOrdersResult = z.infer<typeof expireUnpaidOrdersSchema>;

export type OrderWithItems = Tables<"orders"> & {
  readonly order_items: readonly Tables<"order_items">[];
};

export type CustomerOrderSummaryRow = Tables<"orders"> & {
  readonly kitchens: { readonly display_name: string; readonly slug: string } | null;
  readonly order_items: readonly {
    readonly item_name_snapshot: string;
    readonly quantity: number;
  }[];
};

export type KitchenOrderSummaryRow = Tables<"orders"> & {
  readonly order_items: readonly {
    readonly item_name_snapshot: string;
    readonly quantity: number;
  }[];
};

/**
 * Invokes `rpc_reserve_and_create_order` to atomically reserve stock, compute server totals,
 * issue gap-free identifiers, and create the initial order + manual UPI payment record.
 */
export async function reserveAndCreateOrder(
  client: TypedSupabaseClient,
  input: ReserveAndCreateOrderInput
): Promise<ReserveAndCreateOrderResult> {
  const { data, error } = await client.rpc("rpc_reserve_and_create_order", {
    p_kitchen_id: input.kitchenId,
    p_schedule_id: input.scheduleId,
    p_address_id: input.addressId,
    p_items: input.items.map((item) => ({
      menu_schedule_item_id: item.menuScheduleItemId,
      quantity: item.quantity,
    })),
    p_idempotency_key: input.idempotencyKey,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to reserve stock and create order.");
  }

  return reserveAndCreateOrderSchema.parse(data);
}

/**
 * Invokes `rpc_transition_order_status` to advance an order via DB-enforced transitions
 * and release reserved/sold portions idempotently on cancellation, rejection, or expiry.
 */
export async function transitionOrderStatus(
  client: TypedSupabaseClient,
  input: TransitionOrderStatusInput
): Promise<TransitionOrderStatusResult> {
  const { data, error } = await client.rpc("rpc_transition_order_status", {
    p_order_id: input.orderId,
    p_to_status: input.toStatus,
    ...(input.reason !== undefined && input.reason !== null ? { p_reason: input.reason } : {}),
  });

  if (error) {
    throw mapPostgresError(error, "Unable to update order status.");
  }

  return transitionOrderStatusSchema.parse(data);
}

/**
 * Fetches an order header joined with its snapshot `order_items`.
 */
export async function getOrderByIdWithItems(
  client: TypedSupabaseClient,
  orderId: string
): Promise<OrderWithItems | null> {
  const { data, error } = await client
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", orderId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch order details.");
  }

  return data;
}

/**
 * Lists recent orders belonging to `customerId`.
 */
export async function listCustomerOrders(
  client: TypedSupabaseClient,
  customerId: string,
  limit = 20
): Promise<Tables<"orders">[]> {
  const { data, error } = await client
    .from("orders")
    .select("*")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list customer orders.");
  }

  return data ?? [];
}

/**
 * Lists orders belonging to `kitchenId`, optionally filtered by lifecycle status.
 */
export async function listKitchenOrders(
  client: TypedSupabaseClient,
  kitchenId: string,
  status?: Enums<"order_status"> | undefined,
  limit = 50
): Promise<Tables<"orders">[]> {
  let query = client.from("orders").select("*").eq("kitchen_id", kitchenId);

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list kitchen orders.");
  }

  return data ?? [];
}

/**
 * Lists kitchen orders projected with line-item summaries for the chef order queue.
 */
export async function listKitchenOrderSummaries(
  client: TypedSupabaseClient,
  kitchenId: string,
  limit = 50
): Promise<KitchenOrderSummaryRow[]> {
  const { data, error } = await client
    .from("orders")
    .select("*, order_items(item_name_snapshot, quantity)")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list kitchen order summaries.");
  }

  return data ?? [];
}

/**
 * Lists customer orders with kitchen identity and line-item summary projections.
 */
export async function listCustomerOrderSummaries(
  client: TypedSupabaseClient,
  customerId: string,
  limit = 20
): Promise<CustomerOrderSummaryRow[]> {
  const { data, error } = await client
    .from("orders")
    .select("*, kitchens(display_name, slug), order_items(item_name_snapshot, quantity)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list customer order summaries.");
  }

  return data ?? [];
}

/**
 * Lists chronological append-only status transitions for `orderId`.
 */
export async function listOrderStatusHistory(
  client: TypedSupabaseClient,
  orderId: string
): Promise<Tables<"order_status_history">[]> {
  const { data, error } = await client
    .from("order_status_history")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to list order status history.");
  }

  return data ?? [];
}

/**
 * Invokes `rpc_expire_unpaid_orders` (service-role exclusive) to expire stale awaiting_payment orders
 * and release reserved schedule inventory idempotently.
 */
export async function expireUnpaidOrdersRpc(
  client: TypedSupabaseClient,
  batchLimit = 50
): Promise<ExpireUnpaidOrdersResult> {
  const { data, error } = await client.rpc("rpc_expire_unpaid_orders", {
    p_batch_limit: batchLimit,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to expire stale unpaid orders.");
  }

  return expireUnpaidOrdersSchema.parse(data);
}
