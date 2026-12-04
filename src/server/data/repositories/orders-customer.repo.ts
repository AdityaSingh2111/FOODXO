// src/server/data/repositories/orders-customer.repo.ts
// Customer-scoped order summary queries including menu item IDs for reorder and active order tracking.
import "server-only";

import { ACTIVE_CUSTOMER_ORDER_STATUSES } from "@/lib/domain/state-machines";
import { mapPostgresError } from "@/server/data/pg-error";

import type { Enums, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export { ACTIVE_CUSTOMER_ORDER_STATUSES };

export type CustomerOrderSummaryRow = Pick<
  Tables<"orders">,
  "id" | "order_number" | "kitchen_id" | "status" | "grand_total_paise" | "created_at"
> & {
  readonly kitchens: { readonly display_name: string; readonly slug: string } | null;
  readonly order_items: readonly {
    readonly menu_item_id: string;
    readonly item_name_snapshot: string;
    readonly quantity: number;
  }[];
};

const CUSTOMER_ORDER_SUMMARY_SELECT =
  "id, order_number, kitchen_id, status, grand_total_paise, created_at, kitchens(display_name, slug), order_items(menu_item_id, item_name_snapshot, quantity)";

export interface CustomerActiveOrderSummaryRow {
  readonly id: string;
  readonly order_number: string;
  readonly status: Enums<"order_status">;
  readonly grand_total_paise: number;
  readonly created_at: string;
  readonly kitchens: { readonly display_name: string; readonly slug: string } | null;
}

/**
 * Lists customer orders with kitchen identity, slug, and dish references for summaries and reorder.
 */
export async function listCustomerOrderSummaries(
  client: TypedSupabaseClient,
  customerId: string,
  limit = 20
): Promise<CustomerOrderSummaryRow[]> {
  const { data, error } = await client
    .from("orders")
    .select(CUSTOMER_ORDER_SUMMARY_SELECT)
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list customer order summaries.");
  }

  return data ?? [];
}

/**
 * Returns the customer's single most recent non-terminal active order for live tracker pills.
 */
export async function getLatestCustomerActiveOrderSummary(
  client: TypedSupabaseClient,
  customerId: string
): Promise<CustomerActiveOrderSummaryRow | null> {
  const { data, error } = await client
    .from("orders")
    .select("id, order_number, status, grand_total_paise, created_at, kitchens(display_name, slug)")
    .eq("customer_id", customerId)
    .in("status", [...ACTIVE_CUSTOMER_ORDER_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch latest active customer order.");
  }

  return data;
}
